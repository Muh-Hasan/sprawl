import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { attachmentUrl } from '../../../../src/shared/attachments'
import { localInstant } from '../../../../src/shared/due'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import { DrawingsService } from '../../../../src/main/services/drawings'
import { ExportService, Names } from '../../../../src/main/services/export/vaultExport'
import { attachmentRelPath, FilesService } from '../../../../src/main/services/files'
import { LogService } from '../../../../src/main/services/log'
import { NotesService } from '../../../../src/main/services/notes'
import { useTempDirs } from '../../helpers/tmp'

// Log times are local: pin the zone so the snapshot is the same on every machine.
const savedTz = process.env['TZ']
process.env['TZ'] = 'Europe/London'
afterAll(() => {
  if (savedTz === undefined) delete process.env['TZ']
  else process.env['TZ'] = savedTz
})

const tempDir = useTempDirs()

/** A real 3×2 PNG. */
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII=',
    'base64',
  ),
)

let handle: DbHandle
let vault: string
let out: string
let now: number
let notes: NotesService
let drawings: DrawingsService
let files: FilesService
let log: LogService
let exporter: ExportService

beforeEach(() => {
  process.env['TZ'] = 'Europe/London'
  handle = openDatabase(':memory:')
  vault = tempDir()
  out = tempDir()
  now = localInstant('2026-11-24', '09:40')
  const deps = { db: () => handle, now: () => now }
  notes = new NotesService(deps)
  drawings = new DrawingsService(deps)
  log = new LogService(deps)
  files = new FilesService({ ...deps, root: () => vault })
  exporter = new ExportService({ ...deps, root: () => vault })
})
afterEach(() => handle.close())

const text = (t: string, styles = {}) => ({ type: 'text', text: t, styles })
const block = (type: string, content: unknown[] = [], props = {}) => ({
  id: Math.random().toString(36).slice(2),
  type,
  props,
  content,
  children: [],
})
const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

/** An image in the vault with a fixed id (the files service picks a random one). */
function addImage(id: string, name: string): string {
  const rel = attachmentRelPath(now, id, name)
  mkdirSync(dirname(join(vault, rel)), { recursive: true })
  writeFileSync(join(vault, rel), PNG)
  handle.sqlite
    .prepare(
      `INSERT INTO attachments (id, rel_path, orig_name, mime, size, sha256, width, height, created_at)
       VALUES (?, ?, ?, 'image/png', ?, ?, 3, 2, ?)`,
    )
    .run(id, rel, name, PNG.length, `hash-${id}`, now)
  return id
}

/** A note with a checklist, an image and a `[[link]]` to another note and a drawing. */
function seed(): void {
  const image = addImage('img1', 'Wireframe sketch.png')
  const drawing = drawings.create('Onboarding flow')
  drawings.save(
    drawing.id,
    JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} }),
    PNG,
  )
  notes.create({ id: 'other', title: 'Q4 planning', color: 'sage' })
  notes.create({ id: 'home', title: 'Homepage redo', color: 'sand' })
  notes.update('home', {
    dueDay: '2026-11-30',
    dueTime: '10:00',
    remind: 'at',
    bodyJson: JSON.stringify([
      block('paragraph', [
        text('Ship the '),
        text('new', { bold: true }),
        text(' hero. See '),
        { type: 'ref', props: { kind: 'note', id: 'other' } },
        text(' and '),
        { type: 'ref', props: { kind: 'drawing', id: drawing.id } },
        text('.'),
      ]),
      block('heading', [text('Checklist')], { level: 1 }),
      block('checkListItem', [text('Copy')], { checked: true }),
      block('checkListItem', [text('Images')], { checked: false }),
      block('image', [], { url: attachmentUrl(image), name: 'Wireframe sketch.png', caption: '' }),
      block('paragraph'),
    ]),
  })
  notes.addLink('home', 'https://figma.com/file/abc', 'Figma')
}

describe('markdown export', () => {
  it('writes a note with a checklist, an image and a ref as the stored snapshot', async () => {
    seed()
    const dir = await exporter.exportVault(out)
    expect(dir).toBe(join(out, 'export-2026-11-24'))
    await expect(read(dir, 'notes', 'homepage-redo.md')).toMatchFileSnapshot(
      '__snapshots__/homepage-redo.md',
    )
  })

  it('writes drawings, attachments and the log', async () => {
    seed()
    notes.setDone('other', true)
    now = localInstant('2026-11-24', '13:15')
    log.addManual('2026-11-24', 'Called the bank\nabout the card')
    const dir = await exporter.exportVault(out)

    expect(readdirSync(join(dir, 'notes')).sort()).toEqual(['homepage-redo.md', 'q4-planning.md'])
    const scene = JSON.parse(read(dir, 'drawings', 'onboarding-flow.excalidraw'))
    expect(scene).toMatchObject({ type: 'excalidraw', version: 2, elements: [{ id: 'e1' }] })
    expect(readFileSync(join(dir, 'drawings', 'onboarding-flow.png'))).toEqual(Buffer.from(PNG))

    const image = read(dir, 'notes', 'homepage-redo.md').match(/\]\(\.\.\/(attachments\/[^)]+)\)/)
    expect(image).not.toBeNull()
    expect(readFileSync(join(dir, image![1]!))).toEqual(Buffer.from(PNG))

    expect(read(dir, 'log', '2026-11-24.md')).toBe(
      [
        '# Tuesday 24 November 2026',
        '',
        '- 09:40 ✓ Q4 planning',
        '- 13:15 Called the bank\\',
        '  about the card',
        '',
      ].join('\n'),
    )
    expect(read(dir, 'notes', 'q4-planning.md')).toContain('done: 2026-11-24T09:40:00.000Z')
  })

  it('leaves out deleted notes and drawings, and skips attachments missing from disk', async () => {
    notes.create({ id: 'a', title: 'Kept', color: 'stone' })
    notes.create({ id: 'b', title: 'Binned', color: 'stone' })
    notes.remove('b')
    const d = drawings.create('Gone')
    drawings.remove(d.id)
    files.importFromBuffer('lost.png', 'image/png', PNG)
    const [rel] = readdirSync(join(vault, 'attachments'), { recursive: true }).filter((p) =>
      String(p).endsWith('.png'),
    )
    // Delete the vault copy, as if it was removed by hand.
    rmSync(join(vault, 'attachments', String(rel)))

    const dir = await exporter.exportVault(out)
    expect(readdirSync(join(dir, 'notes'))).toEqual(['kept.md'])
    expect(readdirSync(join(dir, 'drawings'))).toEqual([])
    expect(existsSync(join(dir, 'attachments'))).toBe(false)
  })

  it('picks a new folder name when one is taken, and leaves no partial folder', async () => {
    mkdirSync(join(out, 'export-2026-11-24'))
    const dir = await exporter.exportVault(out)
    expect(dir).toBe(join(out, 'export-2026-11-24-2'))
    expect(readdirSync(out).sort()).toEqual(['export-2026-11-24', 'export-2026-11-24-2'])
  })

  it('removes the partial folder when writing fails', async () => {
    notes.create({ id: 'a', title: 'A', color: 'stone' })
    // A file where the folder should go: creating the export inside it fails.
    const blocked = join(out, 'file')
    writeFileSync(blocked, '')
    await expect(exporter.exportVault(blocked)).rejects.toThrow()
    expect(readdirSync(out)).toEqual(['file'])
  })
})

describe('single note export', () => {
  it('writes the note as the vault export does, with its files beside it', async () => {
    seed()
    const file = join(out, 'My homepage.md')
    expect(await exporter.exportNote('home', file)).toBe(file)

    const vaultCopy = read(await exporter.exportVault(vault), 'notes', 'homepage-redo.md')
    const note = read(file)
    // Only the image link differs: it points into the folder beside the file.
    expect(note).toBe(
      vaultCopy.replace(
        '](../attachments/2026/11/img1-wireframe-sketch.png)',
        '](<My homepage-files/img1-wireframe-sketch.png>)',
      ),
    )
    expect(readdirSync(out).sort()).toEqual(['My homepage-files', 'My homepage.md'])
    expect(readFileSync(join(out, 'My homepage-files', 'img1-wireframe-sketch.png'))).toEqual(
      Buffer.from(PNG),
    )
  })

  it('writes no files folder for a note without files', async () => {
    notes.create({ id: 'a', title: 'Plain', color: 'stone' })
    await exporter.exportNote('a', join(out, 'plain.md'))
    expect(readdirSync(out)).toEqual(['plain.md'])
    expect(read(out, 'plain.md')).toContain('\n# Plain\n')
  })

  it("refuses a deleted note, and suggests the title's slug as the file name", async () => {
    notes.create({ id: 'a', title: 'Q4 planning!', color: 'stone' })
    notes.create({ id: 'b', title: '', color: 'stone' })
    expect(exporter.noteFileName('a')).toBe('q4-planning.md')
    expect(exporter.noteFileName('b')).toBe('untitled.md')
    notes.remove('a')
    await expect(exporter.exportNote('a', join(out, 'a.md'))).rejects.toThrow('missing note')
    expect(readdirSync(out)).toEqual([])
  })
})

describe('export file names', () => {
  it('slugifies titles and numbers repeats', () => {
    const names = new Names('untitled')
    expect(['Q4 planning', 'Q4 Planning!', '', '  ', 'Café'].map((t) => names.next(t))).toEqual([
      'q4-planning',
      'q4-planning-2',
      'untitled',
      'untitled-2',
      'cafe',
    ])
  })
})
