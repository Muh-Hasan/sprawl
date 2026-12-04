import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { localInstant } from '../../../../src/shared/due'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import { BackupService, backupsToPrune } from '../../../../src/main/services/backup'
import { NotesService } from '../../../../src/main/services/notes'
import { useTempDirs } from '../../helpers/tmp'

const tempDir = useTempDirs()

let handle: DbHandle
let vault: string
let now: number
let daily: boolean
let backups: BackupService

beforeEach(() => {
  handle = openDatabase(':memory:')
  vault = tempDir()
  now = localInstant('2026-11-24', '09:40')
  daily = true
  backups = new BackupService({
    db: () => handle,
    root: () => vault,
    now: () => now,
    daily: () => daily,
  })
})
afterEach(() => handle.close())

const zipsIn = (dir: string) => readdirSync(dir).filter((n) => n.endsWith('.zip'))

describe('backupsToPrune', () => {
  it('keeps the newest 7 by the date in the name, and never touches other files', () => {
    const names = [
      'notes.txt',
      ...Array.from(
        { length: 9 },
        (_, i) => `sprawl-2026-11-${String(10 + i).padStart(2, '0')}.zip`,
      ),
      'sprawl-2026-11-24.zip.partial',
    ].reverse()
    expect(backupsToPrune(names)).toEqual(['sprawl-2026-11-10.zip', 'sprawl-2026-11-11.zip'])
    expect(backupsToPrune(names.slice(0, 4))).toEqual([])
  })
})

describe('BackupService', () => {
  it('zips the database and the attachments into backups/sprawl-<day>.zip', async () => {
    new NotesService({ db: () => handle, now: () => now }).create({
      id: 'n1',
      title: 'Call the bank',
      color: 'sand',
    })
    const image = join(vault, 'attachments', '2026', '11', 'a1-wireframe.png')
    mkdirSync(join(image, '..'), { recursive: true })
    writeFileSync(image, 'png bytes')

    const zip = await backups.backupNow()
    expect(zip).toBe(join(vault, 'backups', 'sprawl-2026-11-24.zip'))
    expect(readdirSync(join(vault, 'backups'))).toEqual(['sprawl-2026-11-24.zip'])

    const files = unzipSync(readFileSync(zip))
    expect(Object.keys(files).sort()).toEqual(['attachments/2026/11/a1-wireframe.png', 'sprawl.db'])
    expect(Buffer.from(files['attachments/2026/11/a1-wireframe.png']!).toString()).toBe('png bytes')
    const db = Buffer.from(files['sprawl.db']!)
    expect(db.subarray(0, 16).toString()).toBe('SQLite format 3\0')
    expect(db.includes('Call the bank')).toBe(true)
  })

  it('replaces the same day backup and keeps the newest 7', async () => {
    const dir = join(vault, 'backups')
    mkdirSync(dir)
    for (let day = 10; day <= 17; day++) writeFileSync(join(dir, `sprawl-2026-11-${day}.zip`), '')
    writeFileSync(join(dir, 'mine.txt'), '')

    await backups.backupNow()
    await backups.backupNow()
    expect(zipsIn(dir)).toEqual([
      'sprawl-2026-11-12.zip',
      'sprawl-2026-11-13.zip',
      'sprawl-2026-11-14.zip',
      'sprawl-2026-11-15.zip',
      'sprawl-2026-11-16.zip',
      'sprawl-2026-11-17.zip',
      'sprawl-2026-11-24.zip',
    ])
    expect(readdirSync(dir)).toContain('mine.txt')
  })

  it('makes one daily backup a day, and none while it is turned off', async () => {
    expect(await backups.daily()).toBe(join(vault, 'backups', 'sprawl-2026-11-24.zip'))
    expect(await backups.daily()).toBeNull()

    now = localInstant('2026-11-25', '08:00')
    daily = false
    expect(await backups.daily()).toBeNull()
    daily = true
    expect(await backups.daily()).toBe(join(vault, 'backups', 'sprawl-2026-11-25.zip'))
    expect(zipsIn(join(vault, 'backups'))).toHaveLength(2)
  })

  it('shares one run between two calls at once', async () => {
    const [a, b] = await Promise.all([backups.backupNow(), backups.backupNow()])
    expect(a).toBe(b)
  })

  it('fails without an open vault', async () => {
    const none = new BackupService({
      db: () => null,
      root: () => null,
      now: () => now,
      daily: () => true,
    })
    await expect(none.backupNow()).rejects.toThrow('No vault is open')
    expect(await none.daily()).toBeNull()
  })
})
