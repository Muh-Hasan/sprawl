import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { join, relative } from 'node:path'
import { finished } from 'node:stream/promises'
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { VAULT_DB_FILE } from '@shared/constants'
import { dayKey } from '@shared/due'
import type { DbHandle } from '../db/client'
import { ATTACHMENTS_DIR } from './files'

/** The vault's backup folder (ARCHITECTURE §3). */
export const BACKUPS_DIR = 'backups'
/** How many backups rotation keeps. */
export const KEEP_BACKUPS = 7
/** The daily check waits this long after launch, so it never slows startup. */
const FIRST_CHECK_MS = 60_000
/** Then it looks again this often, for a Sprawl that stays open past midnight. */
const RECHECK_MS = 60 * 60_000

const BACKUP_NAME = /^sprawl-\d{4}-\d{2}-\d{2}\.zip$/

export interface BackupDeps {
  db: () => DbHandle | null
  /** The open vault's folder. */
  root: () => string | null
  now: () => number
  /** The `autoBackup` setting. */
  daily: () => boolean
}

/**
 * Backups (PRODUCT §3.6): `backups/sprawl-YYYY-MM-DD.zip` in the vault, holding `sprawl.db` and
 * the `attachments/` folder, so unzipping one gives back a whole vault. One per day (a second
 * backup the same day replaces it), and only the newest 7 are kept.
 *
 * The database is copied with SQLite's online backup, so the copy is consistent even while
 * Sprawl writes. The zip is streamed to a `.partial` file that's renamed when complete: a
 * failed backup never replaces a good one.
 */
export class BackupService {
  private running: Promise<string> | null = null
  private timers: ReturnType<typeof setTimeout>[] = []

  constructor(private readonly deps: BackupDeps) {}

  /** Backs up the open vault now and resolves to the zip. A second call joins the first. */
  backupNow(): Promise<string> {
    this.running ??= this.run().finally(() => (this.running = null))
    return this.running
  }

  /** The daily backup: makes today's zip if `autoBackup` is on and there isn't one yet. */
  async daily(): Promise<string | null> {
    const root = this.deps.root()
    if (!root || !this.deps.daily() || this.running) return null
    if (existsSync(this.target(root))) return null
    return this.backupNow()
  }

  /** Calls `check` (the daily backup, its errors handled) a minute after launch and then hourly. */
  start(check: () => unknown): void {
    this.stop()
    this.timers.push(setTimeout(check, FIRST_CHECK_MS), setInterval(check, RECHECK_MS))
  }

  stop(): void {
    for (const timer of this.timers.splice(0)) clearTimeout(timer)
  }

  private target(root: string): string {
    return join(root, BACKUPS_DIR, `sprawl-${dayKey(this.deps.now())}.zip`)
  }

  private async run(): Promise<string> {
    const handle = this.deps.db()
    const root = this.deps.root()
    if (!handle || !root) throw new Error('No vault is open')
    const dir = join(root, BACKUPS_DIR)
    await mkdir(dir, { recursive: true })

    const target = this.target(root)
    const partial = `${target}.partial`
    const dbCopy = `${target}.db.partial`
    try {
      await handle.sqlite.backup(dbCopy)
      await writeZip(partial, [
        { name: VAULT_DB_FILE, path: dbCopy, deflate: true },
        ...(await listFiles(root, ATTACHMENTS_DIR)).map((name) => ({
          name,
          path: join(root, ...name.split('/')),
          // Images and PDFs are compressed already: store them as they are.
          deflate: false,
        })),
      ])
      await rename(partial, target)
    } catch (err) {
      await rm(partial, { force: true })
      throw err
    } finally {
      await rm(dbCopy, { force: true })
    }
    await pruneBackups(dir)
    return target
  }
}

/** The backups to delete: all but the newest `keep` of Sprawl's own zips (by date in the name). */
export function backupsToPrune(names: string[], keep = KEEP_BACKUPS): string[] {
  const backups = names.filter((n) => BACKUP_NAME.test(n)).sort()
  return backups.slice(0, Math.max(0, backups.length - keep))
}

/** Deletes the backups past the newest 7. Other files in the folder are left alone. */
export async function pruneBackups(dir: string): Promise<void> {
  for (const name of backupsToPrune(await readdir(dir))) {
    await rm(join(dir, name), { force: true })
  }
}

/** Every file under `root/sub`, as forward-slash paths relative to `root`. */
async function listFiles(root: string, sub: string): Promise<string[]> {
  const base = join(root, sub)
  if (!existsSync(base)) return []
  const entries = await readdir(base, { recursive: true, withFileTypes: true })
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort()
}

interface ZipEntry {
  /** The path inside the zip. */
  name: string
  /** The file on disk. */
  path: string
  deflate: boolean
}

/** Streams `entries` into a zip at `file`, a chunk at a time, so big vaults never sit in memory. */
async function writeZip(file: string, entries: ZipEntry[]): Promise<void> {
  const out = createWriteStream(file)
  let error: Error | null = null
  out.on('error', (err) => (error ??= err))
  const zip = new Zip((err, chunk, final) => {
    if (err) error ??= err
    else out.write(chunk)
    if (final) out.end()
  })
  const check = (): void => {
    if (error) throw error
  }
  try {
    for (const entry of entries) {
      const input = entry.deflate
        ? new ZipDeflate(entry.name, { level: 6 })
        : new ZipPassThrough(entry.name)
      zip.add(input)
      for await (const chunk of createReadStream(entry.path)) {
        input.push(chunk as Buffer)
        check()
        if (out.writableNeedDrain) await once(out, 'drain')
      }
      input.push(new Uint8Array(0), true)
      check()
    }
    zip.end()
    await finished(out)
    check()
  } catch (err) {
    out.destroy()
    await finished(out).catch(() => {})
    throw err
  }
}
