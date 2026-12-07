import type { NoteColor, RemindOption } from './constants'

/**
 * Data types shared by main and renderer (ARCHITECTURE §4–5). IDs are nanoid text and
 * timestamps are integer ms since epoch (UTC).
 */

export const CANVAS_ITEM_KINDS = ['note', 'drawing', 'image', 'link'] as const
export type CanvasItemKind = (typeof CANVAS_ITEM_KINDS)[number]

/** A card's position and size in world coordinates, and its stacking order. */
export interface CanvasRect {
  x: number
  y: number
  w: number
  h: number
}

/** What a note card shows of its note: the title, preview and the chips row (UI_SPEC §4.5). */
export interface CardNote {
  title: string
  color: NoteColor
  /** The start of the body as plain text (`body_text`), for the card preview. */
  preview: string
  checkTotal: number
  checkDone: number
  attachCount: number
  linkCount: number
  dueDay: string | null
  dueTime: string | null
  /** When the note was marked done, or null. Done cards hide unless "Show done" is on. */
  doneAt: number | null
  /** When the note was pinned to the sidebar, or null. */
  pinnedAt: number | null
}

/** The fields the renderer chooses for a card (the rest is set by main). */
export interface CanvasItemInput extends CanvasRect {
  id: string
  kind: CanvasItemKind
  /** The note, drawing or attachment id; null for a link card. */
  refId: string | null
  /** Link cards only. */
  url: string | null
  /** A link card's label, or an image card's file name. */
  title: string | null
  z: number
}

/** What a drawing card shows of its drawing: the title and the thumbnail (UI_SPEC §4.6). */
export interface CardDrawing {
  title: string
  /** The drawing's last save, which versions its thumbnail URL. */
  updatedAt: number
  /** `sprawl-file://thumb/<id>?v=<updatedAt>`, or null before the first thumbnail is saved. */
  thumbUrl: string | null
}

/**
 * A row of `canvas_items`, plus its note's card fields for a note card and its drawing's for a
 * drawing card.
 */
export interface CanvasItem extends CanvasItemInput {
  createdAt: number
  updatedAt: number
  note?: CardNote
  drawing?: CardDrawing
}

/**
 * A new note. On the canvas it's created together with its card (a note never exists on the
 * canvas without one).
 */
export interface NewNote {
  id: string
  title: string
  color: NoteColor
  /** Plain text for the body, one paragraph per line (a note made by pasting text). */
  body?: string
  /** Copy the body and links of this note (a canvas duplicate, PRODUCT §3.1). */
  copyOf?: string
  /** An attachment id: the body is a file block for it (a file dropped on the canvas). */
  file?: string
}

/**
 * A new, empty drawing. On the canvas it's created together with its card (the Drawing tool), so
 * undo removes both.
 */
export interface NewDrawing {
  id: string
  /** Defaults to "Untitled drawing". */
  title?: string
}

/** An external URL attached to a note (`note_links`). */
/**
 * What a web page says about itself (ARCHITECTURE §2, link previews), for link cards and note
 * links. The image and icon are https URLs the renderer loads when it shows them.
 */
export interface LinkPreview {
  title: string | null
  description: string | null
  imageUrl: string | null
  iconUrl: string | null
}

export interface NoteLink {
  id: string
  noteId: string
  url: string
  label: string | null
  position: number
}

/** A note as stored (ARCHITECTURE §4), with its links in order. */
export interface Note {
  id: string
  title: string
  /** The BlockNote document as JSON. */
  bodyJson: string
  bodyText: string
  color: NoteColor
  dueDay: string | null
  dueTime: string | null
  remind: RemindOption
  remindAt: number | null
  remindedAt: number | null
  doneAt: number | null
  /** When the note was pinned to the sidebar, or null. */
  pinnedAt: number | null
  checkTotal: number
  checkDone: number
  attachCount: number
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  links: NoteLink[]
  /** The note has a card on the canvas (list-only notes don't). */
  onCanvas: boolean
}

/**
 * The note fields `notes.update` changes. Main derives the rest on save: `body_text`, the
 * checklist and attachment counts from the body, and `remind_at` from the due fields
 * (ARCHITECTURE §4). Clearing `dueDay` clears the time and reminder too.
 */
export interface NotePatch {
  title?: string
  color?: NoteColor
  /** The BlockNote document as JSON (an array of blocks). */
  bodyJson?: string
  /** `YYYY-MM-DD`, local. */
  dueDay?: string | null
  /** `HH:mm`, local; null = due "sometime that day". */
  dueTime?: string | null
  remind?: RemindOption
}

export interface NoteLinkPatch {
  url?: string
  label?: string | null
}

export type CanvasItemPatch = Partial<
  Pick<CanvasItemInput, 'x' | 'y' | 'w' | 'h' | 'z' | 'url' | 'title'>
>

/**
 * The unit of canvas persistence and of undo (ARCHITECTURE §5). `canvas.apply` runs a batch in
 * one transaction.
 */
export type CanvasOp =
  | { op: 'create'; item: CanvasItemInput; note?: NewNote; drawing?: NewDrawing }
  | { op: 'update'; id: string; patch: CanvasItemPatch }
  /** Removes the card; a note or drawing card also soft-deletes its note or drawing. */
  | { op: 'delete'; id: string }
  /** The inverse of `delete`: puts the card back with its old id and un-deletes its ref. */
  | { op: 'restore'; item: CanvasItemInput }
  /** Sets the color of a note card's note. */
  | { op: 'setColor'; id: string; color: NoteColor }
  /** Marks a note card's note done (with its log entry) or not done (removing it). */
  | { op: 'setDone'; id: string; done: boolean }

export interface CanvasApplyResult {
  /** The created and restored rows as stored, so the renderer can replace its optimistic copies. */
  created: CanvasItem[]
}

// daily log ----------------------------------------------------------------------------------

export type LogEntryKind = 'done' | 'manual'

/** What a log entry shows of its note while the note exists (and isn't deleted). */
export interface LogEntryNote {
  title: string
  color: NoteColor
}

/** One line of a day's log (ARCHITECTURE §4). */
export interface LogEntry {
  id: string
  /** `YYYY-MM-DD`, local. */
  day: string
  /** The time shown (ms UTC). */
  at: number
  kind: LogEntryKind
  /** Manual: the entry. Done: the note title when it was marked done. */
  text: string
  noteId: string | null
  /** Done entries: the note's live title and color, or null once it's deleted or purged. */
  note: LogEntryNote | null
  createdAt: number
}

/** A day's log, in time order. */
export interface LogDay {
  day: string
  entries: LogEntry[]
}

/** A manual entry's editable fields. The time is a local `HH:mm` on the entry's own day. */
export interface LogEntryPatch {
  text?: string
  time?: string
}

// list view ----------------------------------------------------------------------------------

/** The List view's tabs (PRODUCT §3.3). */
export const LIST_TABS = ['open', 'due', 'done', 'all'] as const
export type ListTab = (typeof LIST_TABS)[number]

/** The List view's sorts, for the Open and All tabs (Due sorts by due date, Done by done time). */
export const LIST_SORTS = ['edited', 'created', 'title', 'due'] as const
export type ListSort = (typeof LIST_SORTS)[number]

/** What `notes.list` returns: a tab, its colors (none = all), a title filter and the sort. */
export interface NoteListQuery {
  tab: ListTab
  colors: NoteColor[]
  /** Matches titles containing it, ignoring case. Empty matches everything. */
  text: string
  sort: ListSort
}

/** What `notes.listCounts` counts: the colors and title filter, across every tab. */
export type NoteCountQuery = Pick<NoteListQuery, 'colors' | 'text'>

/** How many notes each List tab shows for a color and title filter. */
export type NoteListCounts = Record<ListTab, number>

/** One row of the List view (UI_SPEC §5b). */
export interface NoteListRow {
  id: string
  title: string
  color: NoteColor
  /** The first non-empty line of the body. */
  firstLine: string
  checkTotal: number
  checkDone: number
  linkCount: number
  dueDay: string | null
  dueTime: string | null
  doneAt: number | null
  pinnedAt: number | null
  createdAt: number
  updatedAt: number
  onCanvas: boolean
}

/** A note as lists show it (carried over, backlinks). */
export interface NoteSummary {
  id: string
  title: string
  color: NoteColor
}

/** What an internal `[[link]]` (a `ref` in a note's body) can point at. */
export const REF_KINDS = ['note', 'drawing'] as const
export type RefKind = (typeof REF_KINDS)[number]

/** The target of a `[[link]]`: the `ref` inline content's props. */
export interface RefTarget {
  kind: RefKind
  id: string
}

/**
 * A `[[link]]` target as a pill shows it, looked up when the pill renders so renames show
 * everywhere. `color` is null for a drawing. A deleted target (or one purged for good) has
 * `deleted` set; a purged one's title is empty.
 */
export interface RefInfo extends RefTarget {
  title: string
  color: NoteColor | null
  deleted: boolean
}

/** A target the `[[` picker offers. `color` is null for a drawing. */
export type RefCandidate = Omit<RefInfo, 'deleted'>

/**
 * A note that links to the open one ("Linked from"), with the text around the first link, as
 * the body reads now (linked titles filled in), shortened to stay around it.
 */
export interface Backlink extends NoteSummary {
  snippet: string
}

/**
 * A file copied into the vault's `attachments/` folder (ARCHITECTURE §3–4). The renderer reaches
 * it through `url` (`sprawl-file://attachment/<id>`), never through a file path.
 */
export interface Attachment {
  id: string
  url: string
  origName: string
  mime: string
  size: number
  /** Images only, when the format's header gives a size. */
  width: number | null
  height: number | null
  createdAt: number
}

// search ------------------------------------------------------------------------------------

/** What search finds, in the order its groups show (PRODUCT §3.6). */
export const SEARCH_KINDS = ['note', 'drawing', 'log'] as const
export type SearchKind = (typeof SEARCH_KINDS)[number]

/** A run of a result's text; `hit` marks the words that matched the query. */
export interface SearchSpan {
  text: string
  hit: boolean
}

interface SearchHitBase {
  id: string
  /** The best stretch of the body or text around the matches, on one line. */
  snippet: SearchSpan[]
}

/** A live note (done ones too), with what the palette row shows. */
export interface NoteSearchHit extends SearchHitBase {
  kind: 'note'
  title: string
  /** The title with the matched words marked. */
  titleSpans: SearchSpan[]
  color: NoteColor
  dueDay: string | null
  dueTime: string | null
  doneAt: number | null
  onCanvas: boolean
  updatedAt: number
}

/** A live drawing, found by its title or the text drawn in it. */
export interface DrawingSearchHit extends SearchHitBase {
  kind: 'drawing'
  title: string
  titleSpans: SearchSpan[]
  onCanvas: boolean
  updatedAt: number
}

/** A manual daily log entry; opening it opens its day. */
export interface LogSearchHit extends SearchHitBase {
  kind: 'log'
  day: string
  at: number
}

export type SearchResult = NoteSearchHit | DrawingSearchHit | LogSearchHit

// drawings -----------------------------------------------------------------------------------

/** A drawing as stored (ARCHITECTURE §4), with its Excalidraw scene. */
export interface Drawing {
  id: string
  title: string
  /** The Excalidraw scene as JSON: `{ elements, appState, files }`. */
  sceneJson: string
  /** `sprawl-file://thumb/<id>?v=<updatedAt>`, or null before the first thumbnail is saved. */
  thumbUrl: string | null
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  /** The drawing has a card on the canvas. */
  onCanvas: boolean
}

/** A drawing as the List's Drawings grid shows it (UI_SPEC §7). */
export type DrawingSummary = Omit<Drawing, 'sceneJson' | 'deletedAt'>
