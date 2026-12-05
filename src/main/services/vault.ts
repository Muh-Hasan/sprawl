import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_VAULT_DIR, VAULT_DB_FILE } from '@shared/constants'
import type { VaultInfo, VaultProblem } from '@shared/api'
import { NewerVaultError, openDatabase, type DbHandle } from '../db/client'
import { BACKUPS_DIR } from './backup'
import type { ConfigStore } from '../config'

export interface VaultDeps {
  config: ConfigStore
  /** `app.getPath('documents')`. */
  documentsDir: string
  /** `SPRAWL_VAULT`: use this vault, skip onboarding, and don't remember it. */
  envVault: string | null
  /** Runs after a vault opens (the 30-day purge). A failure is logged, not fatal. */
  onOpen?: (handle: DbHandle) => void
}

interface OpenVault {
  path: string
  handle: DbHandle
}

/**
 * The open vault (ARCHITECTURE §3): one folder holding `sprawl.db`, attachments and backups.
 * Exactly one vault is open at a time, and only main touches it.
 */
export class VaultService {
  private current: OpenVault | null = null
  /** The vault that failed to open at startup (the recovery screen), until another opens. */
  private failed: VaultInfo['failed'] = null

  constructor(private readonly deps: VaultDeps) {}

  get defaultPath(): string {
    return join(this.deps.documentsDir, DEFAULT_VAULT_DIR)
  }

  info(): VaultInfo {
    return { path: this.current?.path ?? null, defaultPath: this.defaultPath, failed: this.failed }
  }

  /** The open database, or null before onboarding. */
  db(): DbHandle | null {
    return this.current?.handle ?? null
  }

  /**
   * Opens the vault to use at startup: `SPRAWL_VAULT`, else the remembered one. A remembered
   * folder that no longer exists (deleted, or an unplugged drive) goes back to onboarding
   * instead of silently creating an empty vault in its place. A vault whose database won't open
   * (locked, corrupt or from a newer Sprawl) is reported in `failed`, for the recovery screen.
   */
  restore(): VaultInfo {
    const { envVault, config } = this.deps
    const remembered = config.get().vaultPath
    const path = envVault ?? (remembered && isDirectory(remembered) ? remembered : null)
    if (!path) return this.info()
    try {
      return this.open(path, { remember: !envVault })
    } catch (err) {
      console.error('[vault] could not open', path, err)
      this.failed = { path, problem: vaultProblem(err) }
      return this.info()
    }
  }

  /**
   * Where the recovery screen's Open backup folder points: the failed vault's `backups/`, or
   * the vault folder itself when it has none. Null when no vault failed.
   */
  backupFolder(): string | null {
    if (!this.failed) return null
    const backups = join(this.failed.path, BACKUPS_DIR)
    return isDirectory(backups) ? backups : this.failed.path
  }

  /**
   * Opens the vault in `path`, creating the folder and `sprawl.db` if needed. On success the
   * previous vault is closed and the new path is remembered in config.json.
   */
  open(path: string, { remember = true }: { remember?: boolean } = {}): VaultInfo {
    mkdirSync(path, { recursive: true })
    const handle = openDatabase(join(path, VAULT_DB_FILE)) // throws before anything changes
    this.close()
    this.current = { path, handle }
    this.failed = null
    try {
      this.deps.onOpen?.(handle)
    } catch (err) {
      console.error('[vault] post-open housekeeping failed', err)
    }
    if (remember) this.deps.config.update((c) => void (c.vaultPath = path))
    return this.info()
  }

  close(): void {
    this.current?.handle.close()
    this.current = null
  }
}

/** SQLite and file system codes meaning another program holds the database or its folder. */
const LOCKED = /^(SQLITE_(BUSY|LOCKED|CANTOPEN|PERM|READONLY|IOERR)|EBUSY|EPERM|EACCES)/

/** Sorts an open failure into what the recovery screen tells the user. */
export function vaultProblem(err: unknown): VaultProblem {
  if (err instanceof NewerVaultError) return 'newer'
  const code = (err as { code?: unknown } | null)?.code
  return typeof code === 'string' && LOCKED.test(code) ? 'locked' : 'corrupt'
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory()
  } catch {
    return false
  }
}
