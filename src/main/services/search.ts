import type { NoteColor } from '@shared/constants'
import type {
  DrawingSearchHit,
  LogSearchHit,
  NoteSearchHit,
  SearchKind,
  SearchResult,
} from '@shared/types'
import type { DbHandle } from '../db/client'
import { markWords, queryTerms, snippet, toFtsQuery } from './searchText'

/** How many results each group (notes, drawings, log) gets by default. */
export const SEARCH_LIMIT = 8

export interface SearchDeps {
  /** The open vault's database, or null before onboarding. */
  db: () => DbHandle | null
}

/**
 * Full-text search (PRODUCT §3.6) over the `search_index` FTS5 table, which triggers keep in step
 * with notes, drawings and manual log entries (migration 0002). Every word typed must start a
 * word of the title or the body, case and accents aside. Results come grouped (notes, then
 * drawings, then log entries), best match first: title matches above body ones, then the most
 * recently edited title or text.
 */
export class SearchService {
  constructor(private readonly deps: SearchDeps) {}

  private handle(): DbHandle {
    const handle = this.deps.db()
    if (!handle) throw new Error('No vault is open')
    return handle
  }

  /** Up to `limit` results of each kind for what was typed; none for a query with no words. */
  query(q: string, limit = SEARCH_LIMIT): SearchResult[] {
    const fts = toFtsQuery(q)
    if (fts === null) return []
    const terms = queryTerms(q)
    const { sqlite } = this.handle()
    const rows = <R>(kind: SearchKind, sql: string): R[] =>
      sqlite.prepare(sql).all({ match: `kind:${kind} AND {title body}: (${fts})`, limit }) as R[]
    return [
      ...rows<NoteRow>('note', NOTES_SQL).map((row) => toNoteHit(row, terms)),
      ...rows<DrawingRow>('drawing', DRAWINGS_SQL).map((row) => toDrawingHit(row, terms)),
      ...rows<LogRow>('log', LOG_SQL).map((row) => toLogHit(row, terms)),
    ]
  }
}

/**
 * One kind's query, its table joined as `t`. FTS5 ranks every match (bm25, title hits weighing
 * ten times body ones, see migration 0002; then the row indexed last, which is the one edited
 * last) and keeps the best `@limit`. Deleted notes and drawings aren't in the index, so ranking
 * needn't look at their tables. Only the rows kept read their table and their indexed text
 * (`s.body`). The snippet and the marked title are made in JS: FTS5's own `snippet()` would
 * expand the query's prefixes again for every row.
 */
function groupSql(table: string, cols: string): string {
  return `
    WITH top AS (
      SELECT rowid AS rid, rank AS r FROM search_index
      WHERE search_index MATCH @match
      ORDER BY rank, rowid DESC
      LIMIT @limit
    )
    SELECT ${cols}, s.body AS body
    FROM top JOIN search_index s ON s.rowid = top.rid JOIN ${table} t ON t.id = s.ref_id
    ORDER BY top.r, top.rid DESC`
}

const onCanvas = (kind: SearchKind): string =>
  `EXISTS (SELECT 1 FROM canvas_items c WHERE c.kind = '${kind}' AND c.ref_id = t.id) AS on_canvas`

const NOTES_SQL = groupSql(
  'notes',
  `t.id, t.title, t.color, t.due_day, t.due_time, t.done_at, t.updated_at, ${onCanvas('note')}`,
)

const DRAWINGS_SQL = groupSql('drawings', `t.id, t.title, t.updated_at, ${onCanvas('drawing')}`)

const LOG_SQL = groupSql('log_entries', 't.id, t.day, t.at')

interface NoteRow {
  id: string
  title: string
  color: NoteColor
  due_day: string | null
  due_time: string | null
  done_at: number | null
  updated_at: number
  on_canvas: number
  body: string
}

interface DrawingRow {
  id: string
  title: string
  updated_at: number
  on_canvas: number
  body: string
}

interface LogRow {
  id: string
  day: string
  at: number
  body: string
}

function toNoteHit(row: NoteRow, terms: readonly string[]): NoteSearchHit {
  return {
    kind: 'note',
    id: row.id,
    title: row.title,
    titleSpans: markWords(row.title, terms),
    snippet: snippet(row.body, terms),
    color: row.color,
    dueDay: row.due_day,
    dueTime: row.due_time,
    doneAt: row.done_at,
    onCanvas: row.on_canvas === 1,
    updatedAt: row.updated_at,
  }
}

function toDrawingHit(row: DrawingRow, terms: readonly string[]): DrawingSearchHit {
  return {
    kind: 'drawing',
    id: row.id,
    title: row.title,
    titleSpans: markWords(row.title, terms),
    snippet: snippet(row.body, terms),
    onCanvas: row.on_canvas === 1,
    updatedAt: row.updated_at,
  }
}

function toLogHit(row: LogRow, terms: readonly string[]): LogSearchHit {
  return { kind: 'log', id: row.id, day: row.day, at: row.at, snippet: snippet(row.body, terms) }
}
