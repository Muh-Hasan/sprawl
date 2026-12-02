import { format } from 'date-fns'
import { dueChipLabel, dueState } from '@shared/due'
import type { NoteListRow, NoteSearchHit, SearchResult } from '@shared/types'

/** How many recent notes the palette lists with no query. */
export const RECENT_NOTES = 3

export interface PaletteQuery {
  /** The query started with `>`: list commands only. */
  commandsOnly: boolean
  /** What to match, trimmed, without the `>`. */
  term: string
}

/** Reads what was typed into the palette (PRODUCT §3.6). */
export function parseQuery(raw: string): PaletteQuery {
  const text = raw.trimStart()
  const commandsOnly = text.startsWith('>')
  return { commandsOnly, term: (commandsOnly ? text.slice(1) : text).trim() }
}

/**
 * True if every word of `term` starts a word of `text` ("text big" finds "Make text bigger"),
 * ignoring case. An empty term matches everything.
 */
export function matchesWords(text: string, term: string): boolean {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u)
  return term
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => words.some((word) => word.startsWith(part)))
}

/**
 * Where a note result stands, on the right of its row: "Overdue", "Due Fri", "Done", or where it
 * lives ("Canvas", or "List" for a note with no card).
 */
export function noteContext(
  row: Pick<NoteSearchHit, 'doneAt' | 'dueDay' | 'dueTime' | 'onCanvas'>,
  now: number,
): string {
  if (row.doneAt !== null) return 'Done'
  if (row.dueDay !== null) {
    if (dueState(row.dueDay, row.dueTime, now) === 'overdue') return 'Overdue'
    return `Due ${dueChipLabel(row.dueDay, now)}`
  }
  return row.onCanvas ? 'Canvas' : 'List'
}

/** When a log entry was written, on the right of its row: "Today 14:05", "Yesterday 09:30", "28 Nov 16:00". */
export function logWhen(day: string, at: number, now: number): string {
  return `${dueChipLabel(day, now)} ${format(at, 'HH:mm')}`
}

/** A recent note (no query) as a result row: its title and first line, nothing marked. */
export function recentNoteHit(row: NoteListRow): NoteSearchHit {
  return {
    kind: 'note',
    id: row.id,
    title: row.title,
    titleSpans: row.title ? [{ text: row.title, hit: false }] : [],
    snippet: row.firstLine ? [{ text: row.firstLine, hit: false }] : [],
    color: row.color,
    dueDay: row.dueDay,
    dueTime: row.dueTime,
    doneAt: row.doneAt,
    onCanvas: row.onCanvas,
    updatedAt: row.updatedAt,
  }
}

/** The cmdk value of a result row, which also keeps the selection across new results. */
export function resultValue(result: Pick<SearchResult, 'kind' | 'id'>): string {
  return `${result.kind}:${result.id}`
}
