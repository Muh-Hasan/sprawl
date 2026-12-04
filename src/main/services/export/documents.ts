import { format } from 'date-fns'
import { dayStart } from '@shared/due'
import { blocksToMarkdown, escapeText, type MarkdownContext } from './markdown'

/** The files of an export (ARCHITECTURE §7), as text: a note, a day of the log, a drawing. */

export interface NoteForExport {
  id: string
  title: string
  bodyJson: string
  color: string
  dueDay: string | null
  dueTime: string | null
  remind: string
  doneAt: number | null
  createdAt: number
  updatedAt: number
  links: { url: string; label: string | null }[]
}

/** A note as markdown: YAML front matter, the title as `#`, then the body. */
export function noteDocument(note: NoteForExport, ctx: MarkdownContext): string {
  const front = [
    '---',
    `id: ${yamlString(note.id)}`,
    `title: ${yamlString(note.title)}`,
    `color: ${note.color}`,
    `due: ${note.dueDay ?? 'null'}`,
    `due_time: ${note.dueTime === null ? 'null' : yamlString(note.dueTime)}`,
    `remind: ${note.remind}`,
    `done: ${note.doneAt === null ? 'null' : iso(note.doneAt)}`,
    `created: ${iso(note.createdAt)}`,
    `updated: ${iso(note.updatedAt)}`,
    ...(note.links.length === 0
      ? ['links: []']
      : [
          'links:',
          ...note.links.flatMap((l) => [
            `  - url: ${yamlString(l.url)}`,
            ...(l.label ? [`    label: ${yamlString(l.label)}`] : []),
          ]),
        ]),
    '---',
  ]
  const title = note.title.trim() || 'Untitled note'
  const body = blocksToMarkdown(parseBlocks(note.bodyJson), ctx)
  return [...front, '', `# ${escapeText(title)}`, ...(body ? ['', body] : []), ''].join('\n')
}

export interface LogLine {
  at: number
  kind: string
  /** A manual entry's text, or a done entry's snapshot of the note's title. */
  text: string
  /** A done entry's note's live title, while the note exists and isn't deleted. */
  noteTitle: string | null
}

/** A day of the log: `- 09:40 ✓ Fixed nav bug`, `- 13:15 Called the bank`, in time order. */
export function logDocument(day: string, entries: readonly LogLine[]): string {
  const lines = entries.map((e) => {
    const time = format(new Date(e.at), 'HH:mm')
    if (e.kind === 'done') {
      const title = (e.noteTitle ?? e.text).trim() || 'Untitled note'
      return `- ${time} ✓ ${escapeText(title)}`
    }
    const [first = '', ...rest] = e.text.split(/\r?\n/).map(escapeText)
    // Later lines stay in the item: a hard break, then indented under the text.
    return [`- ${time} ${first}`, ...rest.map((line) => `  ${line}`)].join('\\\n')
  })
  return [`# ${format(dayStart(day), 'EEEE d MMMM yyyy')}`, '', ...lines, ''].join('\n')
}

/** A drawing as an Excalidraw file (opens in excalidraw.com and the VS Code extension). */
export function excalidrawDocument(sceneJson: string): string {
  let scene: { elements?: unknown; appState?: unknown; files?: unknown } = {}
  try {
    const parsed: unknown = JSON.parse(sceneJson)
    if (typeof parsed === 'object' && parsed !== null) scene = parsed as typeof scene
  } catch {
    // A scene that doesn't parse exports as an empty drawing.
  }
  const file = {
    type: 'excalidraw',
    version: 2,
    source: 'sprawl',
    elements: Array.isArray(scene.elements) ? scene.elements : [],
    appState: typeof scene.appState === 'object' && scene.appState !== null ? scene.appState : {},
    files: typeof scene.files === 'object' && scene.files !== null ? scene.files : {},
  }
  return `${JSON.stringify(file, null, 2)}\n`
}

function parseBlocks(json: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(json)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function iso(ms: number): string {
  return new Date(ms).toISOString()
}

/** A YAML double-quoted scalar (JSON's string syntax is valid YAML). */
function yamlString(s: string): string {
  return JSON.stringify(s)
}
