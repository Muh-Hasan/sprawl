import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import {
  attachmentRelPath,
  FilesService,
  howToOpen,
  insideVault,
  mimeFor,
  routeFileRequest,
  slugify,
} from '../../../../src/main/services/files'
import { imageSize } from '../../../../src/main/services/imageSize'
import { localInstant } from '../../../../src/shared/due'
import { useTempDirs } from '../../helpers/tmp'

const tempDir = useTempDirs()

/** A real 3×2 PNG. */
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADklEQVR4nGNogAEGOAsAWhQJAbISPYcAAAAASUVORK5CYII=',
    'base64',
  ),
)

let handle: DbHandle
let root: string
let files: FilesService
const now = localInstant('2026-11-29', '10:00')

beforeEach(() => {
  handle = openDatabase(':memory:')
  root = tempDir()
  files = new FilesService({ db: () => handle, root: () => root, now: () => now })
})

const filesOnDisk = (): string[] =>
  readdirSync(join(root, 'attachments'), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)

describe('FilesService.importFromBuffer', () => {
  it('copies the file into attachments/YYYY/MM and records it', () => {
    const a = files.importFromBuffer('Screen Shot.png', 'image/png', PNG)
    expect(a).toMatchObject({
      origName: 'Screen Shot.png',
      mime: 'image/png',
      size: PNG.byteLength,
      width: 3,
      height: 2,
      createdAt: now,
      url: `sprawl-file://attachment/${a.id}`,
    })
    const relPath = `attachments/2026/11/${a.id}-screen-shot.png`
    expect(readFileSync(join(root, relPath))).toEqual(Buffer.from(PNG))
    const row = handle.sqlite.prepare('SELECT rel_path, sha256 FROM attachments').get() as {
      rel_path: string
      sha256: string
    }
    expect(row.rel_path).toBe(relPath)
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('stores the same bytes once, whatever they are called', () => {
    const first = files.importFromBuffer('a.png', 'image/png', PNG)
    const second = files.importFromBuffer('copy of a.png', '', PNG)
    expect(second.id).toBe(first.id)
    expect(second.origName).toBe('a.png')
    expect(filesOnDisk()).toHaveLength(1)
    expect(handle.sqlite.prepare('SELECT count(*) AS n FROM attachments').get()).toEqual({ n: 1 })
  })

  it('stores different bytes separately', () => {
    files.importFromBuffer('a.txt', 'text/plain', new TextEncoder().encode('one'))
    files.importFromBuffer('a.txt', 'text/plain', new TextEncoder().encode('two'))
    expect(filesOnDisk()).toHaveLength(2)
  })

  it('writes a deleted file back when the same bytes come in again', () => {
    const a = files.importFromBuffer('a.png', 'image/png', PNG)
    rmSync(join(root, `attachments/2026/11/${a.id}-a.png`))
    expect(files.resolve(a.id)).toBeNull()
    files.importFromBuffer('a.png', 'image/png', PNG)
    expect(files.resolve(a.id)?.path).toBe(join(root, 'attachments', '2026', '11', `${a.id}-a.png`))
  })

  it('leaves no temp files behind', () => {
    files.importFromBuffer('a.png', 'image/png', PNG)
    expect(filesOnDisk().some((n) => n.endsWith('.tmp'))).toBe(false)
  })

  it('needs an open vault', () => {
    const closed = new FilesService({ db: () => null, root: () => null })
    expect(() => closed.importFromBuffer('a.png', 'image/png', PNG)).toThrow(/No vault/)
  })
})

describe('FilesService.replace', () => {
  it("writes a located file back in the attachment's place, with its new hash and size", () => {
    const a = files.importFromBuffer('shot.png', 'image/png', PNG)
    const relPath = `attachments/2026/11/${a.id}-shot.png`
    rmSync(join(root, relPath))
    expect(files.resolve(a.id)).toBeNull()

    const bigger = Uint8Array.from([...PNG, 0])
    const back = files.replace(a.id, bigger)
    expect(back).toMatchObject({ id: a.id, url: a.url, size: bigger.byteLength, width: 3 })
    expect(readFileSync(join(root, relPath))).toEqual(Buffer.from(bigger))
    // The new bytes are found by hash: importing them again reuses this attachment.
    expect(files.importFromBuffer('again.png', 'image/png', bigger).id).toBe(a.id)
  })

  it('stops matching by hash when another attachment already holds the bytes', () => {
    const a = files.importFromBuffer('a.png', 'image/png', PNG)
    const text = new TextEncoder().encode('note')
    const b = files.importFromBuffer('b.txt', 'text/plain', text)
    expect(files.replace(a.id, text)).toMatchObject({ id: a.id, size: text.byteLength })
    expect(files.importFromBuffer('c.txt', 'text/plain', text).id).toBe(b.id)
    // a's file no longer holds the PNG, so the PNG is stored afresh.
    expect(files.importFromBuffer('a.png', 'image/png', PNG).id).not.toBe(a.id)
  })

  it('returns null for an attachment that does not exist', () => {
    expect(files.replace('nope', PNG)).toBeNull()
  })
})

describe('FilesService.resolve', () => {
  it('finds the file and its type', () => {
    const a = files.importFromBuffer('notes.pdf', '', new TextEncoder().encode('%PDF'))
    const file = files.resolve(a.id)
    expect(file?.mime).toBe('application/pdf')
    expect(file && existsSync(file.path)).toBe(true)
  })

  it('refuses a stored path that leads outside the attachments folder', () => {
    const a = files.importFromBuffer('a.png', 'image/png', PNG)
    for (const bad of [
      '../sprawl.db',
      'attachments/../sprawl.db',
      'C:/Windows/win.ini',
      'sprawl.db',
    ]) {
      handle.sqlite.prepare('UPDATE attachments SET rel_path = ? WHERE id = ?').run(bad, a.id)
      expect(files.resolve(a.id), bad).toBeNull()
    }
  })

  it('is null for an unknown id', () => {
    expect(files.resolve('nope')).toBeNull()
  })
})

describe('paths', () => {
  it('builds attachments/YYYY/MM/<id>-<slug>.<ext> by the local month', () => {
    const at = localInstant('2027-01-05', '09:00')
    expect(attachmentRelPath(at, 'abc', 'Café Menü (final).JPG')).toBe(
      'attachments/2027/01/abc-cafe-menu-final.jpg',
    )
    expect(attachmentRelPath(at, 'abc', 'README')).toBe('attachments/2027/01/abc-readme')
    expect(attachmentRelPath(at, 'abc', '!!!.png')).toBe('attachments/2027/01/abc-file.png')
  })

  it('slugifies names to safe, short ASCII', () => {
    expect(slugify('  Hello,   World!  ')).toBe('hello-world')
    expect(slugify('日本語')).toBe('file')
    expect(slugify('con:*?<>|')).toBe('con')
    expect(slugify('a'.repeat(100))).toHaveLength(60)
  })

  it('keeps paths inside the vault attachments folder', () => {
    // An absolute path on this OS (CI's unit job runs on Linux).
    const vault = resolve(sep, 'Users', 'me', 'Sprawl')
    expect(insideVault(vault, 'attachments/2026/11/a.png')).toBe(
      join(vault, 'attachments', '2026', '11', 'a.png'),
    )
    expect(insideVault(vault, 'attachments')).toBeNull()
    expect(insideVault(vault, 'attachments/../../secret.txt')).toBeNull()
    expect(insideVault(vault, 'attachments-other/a.png')).toBeNull()
    expect(insideVault(vault, '\\\\server\\share\\a.png')).toBeNull()
    expect(insideVault(vault, 'D:\\a.png')).toBeNull()
  })
})

describe('types and opening', () => {
  it('takes a given type, else goes by the extension', () => {
    expect(mimeFor('a.png', 'IMAGE/PNG')).toBe('image/png')
    expect(mimeFor('a.png', '')).toBe('image/png')
    expect(mimeFor('a.jpeg', 'not a type')).toBe('image/jpeg')
    expect(mimeFor('a.weird', '')).toBe('application/octet-stream')
  })

  it('shows programs in Explorer instead of running them', () => {
    expect(howToOpen('C:\\v\\attachments\\a.pdf')).toBe('open')
    expect(howToOpen('C:\\v\\attachments\\setup.EXE')).toBe('reveal')
    expect(howToOpen('C:\\v\\attachments\\run.ps1')).toBe('reveal')
  })
})

describe('routeFileRequest', () => {
  const file = { path: 'C:\\v\\attachments\\a.png', mime: 'image/png' }
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47])
  const resolve = {
    attachment: (id: string) => (id === 'abc' ? file : null),
    thumb: (id: string) => (id === 'd1' ? png : null),
  }

  it('serves a known attachment', () => {
    expect(routeFileRequest('GET', 'sprawl-file://attachment/abc', resolve)).toEqual({ file })
  })

  it('answers 404 for an unknown or unresolvable attachment', () => {
    expect(routeFileRequest('GET', 'sprawl-file://attachment/zzz', resolve)).toEqual({
      status: 404,
    })
  })

  it("serves a drawing's thumbnail, whatever its version", () => {
    expect(routeFileRequest('GET', 'sprawl-file://thumb/d1?v=42', resolve)).toEqual({ png })
  })

  it('answers 404 for a drawing without a thumbnail', () => {
    expect(routeFileRequest('GET', 'sprawl-file://thumb/d2?v=1', resolve)).toEqual({
      status: 404,
    })
  })

  it('rejects anything that is not an attachment or thumbnail URL', () => {
    for (const url of [
      'sprawl-file://attachment/..%2F..%2Fsprawl.db',
      'sprawl-file://attachment/a/b',
      'sprawl-file://thumb/..%2Fsprawl.db',
      'sprawl-file://other/abc',
      'sprawl-file://attachment/',
      'file:///C:/Windows/win.ini',
    ]) {
      expect(routeFileRequest('GET', url, resolve), url).toEqual({ status: 400 })
    }
  })

  it('only answers reads', () => {
    expect(routeFileRequest('POST', 'sprawl-file://attachment/abc', resolve)).toEqual({
      status: 405,
    })
  })
})

describe('imageSize', () => {
  const bytes = (...parts: (number[] | string)[]): Uint8Array =>
    Uint8Array.from(
      parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)),
    )

  it('reads PNG', () => {
    expect(imageSize(PNG)).toEqual({ width: 3, height: 2 })
  })

  it('reads GIF', () => {
    expect(imageSize(bytes('GIF89a', [0x40, 0x01, 0xf0, 0x00]))).toEqual({
      width: 320,
      height: 240,
    })
  })

  it('reads JPEG past the APP segments', () => {
    const jpeg = bytes(
      [0xff, 0xd8],
      [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00], // APP0, 2 bytes of payload
      [0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03], // SOF0: 640×480
      new Array(12).fill(0),
    )
    expect(imageSize(jpeg)).toEqual({ width: 640, height: 480 })
  })

  it('reads the three WebP kinds', () => {
    const riff = (chunk: string, body: number[]) =>
      bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], body, new Array(8).fill(0))
    // VP8X: 24-bit width-1 and height-1 after 4 flag bytes.
    expect(imageSize(riff('VP8X', [0, 0, 0, 0, 0x3f, 0x01, 0x00, 0xef, 0x00, 0x00]))).toEqual({
      width: 320,
      height: 240,
    })
    // VP8L: signature byte, then 14-bit width-1 and height-1.
    const bits = 319 | (239 << 14)
    expect(
      imageSize(
        riff('VP8L', [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, bits >>> 24]),
      ),
    ).toEqual({ width: 320, height: 240 })
    // VP8: frame tag and start code, then 14-bit width and height.
    expect(imageSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x40, 0x01, 0xf0, 0x00]))).toEqual({
      width: 320,
      height: 240,
    })
  })

  it('gives null for anything else or a cut-off header', () => {
    expect(imageSize(new TextEncoder().encode('<svg/>'))).toBeNull()
    expect(imageSize(PNG.slice(0, 18))).toBeNull()
    expect(imageSize(new Uint8Array())).toBeNull()
  })
})
