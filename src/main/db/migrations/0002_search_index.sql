-- Hand-written: the full-text index's upkeep (ARCHITECTURE §4). Each searchable thing has one
-- row in `search_index`: a note (title; body text plus its links' labels and URLs), a drawing
-- (title; the text of its live text elements) and a manual log entry (its text). Triggers keep
-- the rows in step inside the same transaction as every write, whichever service makes it.
-- Deleted notes and drawings leave the index and come back when restored, so a query needn't
-- look at the notes table to skip them.

-- The table from 0000_init is rebuilt (it never held anything): `kind` is indexed, so a query
-- narrows to one kind inside the index (`kind:note AND {title body}: (...)`) instead of reading
-- every match's row, and prefix indexes make the first letters typed cheap to look up.
DROP TABLE `search_index`;
--> statement-breakpoint
CREATE VIRTUAL TABLE `search_index` USING fts5(
	kind, ref_id UNINDEXED, title, body,
	tokenize = 'unicode61 remove_diacritics 2',
	prefix = '1 2 3'
);
--> statement-breakpoint

-- What each kind puts in the index (live rows only), keyed by the id it points to.
CREATE VIEW `search_note_source` AS
SELECT n.id AS ref_id, n.title AS title,
       n.body_text || coalesce(
         (SELECT char(10) || group_concat(coalesce(l.label || ' ', '') || l.url, char(10))
          FROM note_links l WHERE l.note_id = n.id),
         '') AS body
FROM notes n
WHERE n.deleted_at IS NULL;
--> statement-breakpoint
CREATE VIEW `search_drawing_source` AS
SELECT d.id AS ref_id, d.title AS title,
       coalesce(
         (SELECT group_concat(
                   coalesce(json_extract(e.value, '$.originalText'), json_extract(e.value, '$.text')),
                   char(10))
          FROM json_each(CASE WHEN json_valid(d.scene_json) THEN d.scene_json ELSE '{}' END,
                         '$.elements') e
          WHERE json_extract(e.value, '$.type') = 'text'
            AND coalesce(json_extract(e.value, '$.isDeleted'), 0) = 0),
         '') AS body
FROM drawings d
WHERE d.deleted_at IS NULL;
--> statement-breakpoint
CREATE VIEW `search_log_source` AS
SELECT id AS ref_id, '' AS title, text AS body FROM log_entries WHERE kind = 'manual';
--> statement-breakpoint

-- A title match counts ten times a body match; `kind` and `ref_id` don't count.
INSERT INTO search_index (search_index, rank) VALUES ('rank', 'bm25(0.0, 0.0, 10.0, 1.0)');
--> statement-breakpoint

-- notes ------------------------------------------------------------------------------------
CREATE TRIGGER `search_note_insert` AFTER INSERT ON notes BEGIN
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'note', ref_id, title, body FROM search_note_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_note_update` AFTER UPDATE OF title, body_text, deleted_at ON notes
WHEN old.title IS NOT new.title OR old.body_text IS NOT new.body_text
  OR old.deleted_at IS NOT new.deleted_at BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'note', ref_id, title, body FROM search_note_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_note_delete` AFTER DELETE ON notes BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND ref_id = old.id;
END;
--> statement-breakpoint

-- A note's links are part of its row.
CREATE TRIGGER `search_link_insert` AFTER INSERT ON note_links BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND ref_id = new.note_id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'note', ref_id, title, body FROM search_note_source WHERE ref_id = new.note_id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_link_update` AFTER UPDATE OF url, label ON note_links
WHEN old.url IS NOT new.url OR old.label IS NOT new.label BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND ref_id = new.note_id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'note', ref_id, title, body FROM search_note_source WHERE ref_id = new.note_id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_link_delete` AFTER DELETE ON note_links BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND ref_id = old.note_id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'note', ref_id, title, body FROM search_note_source WHERE ref_id = old.note_id;
END;
--> statement-breakpoint

-- drawings ---------------------------------------------------------------------------------
CREATE TRIGGER `search_drawing_insert` AFTER INSERT ON drawings BEGIN
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'drawing', ref_id, title, body FROM search_drawing_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_drawing_update` AFTER UPDATE OF title, scene_json, deleted_at ON drawings
WHEN old.title IS NOT new.title OR old.scene_json IS NOT new.scene_json
  OR old.deleted_at IS NOT new.deleted_at BEGIN
  DELETE FROM search_index WHERE kind = 'drawing' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'drawing', ref_id, title, body FROM search_drawing_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_drawing_delete` AFTER DELETE ON drawings BEGIN
  DELETE FROM search_index WHERE kind = 'drawing' AND ref_id = old.id;
END;
--> statement-breakpoint

-- manual log entries -----------------------------------------------------------------------
CREATE TRIGGER `search_log_insert` AFTER INSERT ON log_entries WHEN new.kind = 'manual' BEGIN
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'log', ref_id, title, body FROM search_log_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_log_update` AFTER UPDATE OF text ON log_entries
WHEN new.kind = 'manual' AND old.text IS NOT new.text BEGIN
  DELETE FROM search_index WHERE kind = 'log' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, title, body)
  SELECT 'log', ref_id, title, body FROM search_log_source WHERE ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `search_log_delete` AFTER DELETE ON log_entries WHEN old.kind = 'manual' BEGIN
  DELETE FROM search_index WHERE kind = 'log' AND ref_id = old.id;
END;
--> statement-breakpoint

-- Index what the vault already holds.
INSERT INTO search_index (kind, ref_id, title, body)
SELECT 'note', ref_id, title, body FROM search_note_source;
--> statement-breakpoint
INSERT INTO search_index (kind, ref_id, title, body)
SELECT 'drawing', ref_id, title, body FROM search_drawing_source;
--> statement-breakpoint
INSERT INTO search_index (kind, ref_id, title, body)
SELECT 'log', ref_id, title, body FROM search_log_source;
