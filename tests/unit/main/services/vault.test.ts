import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigStore } from '../../../../src/main/config'
import { NewerVaultError } from '../../../../src/main/db/client'
import { VaultService, vaultProblem } from '../../../../src/main/services/vault'
import { useTempDirs } from '../../helpers/tmp'

const tempDir = useTempDirs()
const services: VaultService[] = []
afterEach(() => {
  for (const s of services.splice(0)) s.close()
})

function setup(envVault: string | null = null) {
  const root = tempDir()
  const config = new ConfigStore(join(root, 'userData', 'config.json'))
  const vault = new VaultService({ config, documentsDir: join(root, 'Documents'), envVault })
  services.push(vault)
  return { root, config, vault }
}

describe('VaultService', () => {
  it('starts with no vault and suggests Documents\\Sprawl', () => {
    const { root, vault } = setup()
    expect(vault.restore()).toEqual({
      path: null,
      defaultPath: join(root, 'Documents', 'Sprawl'),
      failed: null,
    })
    expect(vault.db()).toBeNull()
  })

  it('creates the folder and sprawl.db on open, and remembers the path', () => {
    const { root, config, vault } = setup()
    const path = join(root, 'My Vault')
    expect(vault.open(path).path).toBe(path)
    expect(existsSync(join(path, 'sprawl.db'))).toBe(true)
    expect(config.get().vaultPath).toBe(path)
    expect(vault.db()?.sqlite.pragma('journal_mode', { simple: true })).toBe('wal')
  })

  it('reopens the remembered vault on the next start', () => {
    const { root, config, vault } = setup()
    const path = join(root, 'Vault')
    vault.open(path)
    vault.close()

    const next = new VaultService({ config, documentsDir: root, envVault: null })
    services.push(next)
    expect(next.restore().path).toBe(path)
    expect(next.db()).not.toBeNull()
  })

  it('goes back to onboarding when the remembered folder is gone', () => {
    const { root, config, vault } = setup()
    const path = join(root, 'Vault')
    vault.open(path)
    vault.close()
    rmSync(path, { recursive: true, force: true })

    const next = new VaultService({ config, documentsDir: root, envVault: null })
    services.push(next)
    expect(next.restore().path).toBeNull()
    expect(existsSync(path)).toBe(false) // not silently recreated
  })

  it('uses SPRAWL_VAULT without remembering it', () => {
    const root = tempDir()
    const envVault = join(root, 'env-vault')
    const { config, vault } = setup(envVault)
    expect(vault.restore().path).toBe(envVault)
    expect(existsSync(join(envVault, 'sprawl.db'))).toBe(true)
    expect(config.get().vaultPath).toBeNull()
  })

  it('switches vaults, closing the previous database', () => {
    const { root, vault } = setup()
    vault.open(join(root, 'A'))
    const first = vault.db()!
    vault.open(join(root, 'B'))
    expect(first.sqlite.open).toBe(false)
    expect(vault.info().path).toBe(join(root, 'B'))
  })

  describe('a vault that fails to open', () => {
    /** A remembered vault whose sprawl.db is junk, and a fresh service starting on it. */
    function corruptVault() {
      const { root, config, vault } = setup()
      const path = join(root, 'Vault')
      vault.open(path)
      vault.close()
      const db = join(path, 'sprawl.db')
      for (const f of [`${db}-wal`, `${db}-shm`]) rmSync(f, { force: true })
      writeFileSync(db, 'this is not a database '.repeat(200))
      const next = new VaultService({ config, documentsDir: root, envVault: null })
      services.push(next)
      return { root, config, path, db, next }
    }

    it('reports a corrupt database for the recovery screen, keeping the file and the path', () => {
      const { config, path, db, next } = corruptVault()
      const before = readFileSync(db)
      const info = next.restore()
      expect(info.path).toBeNull()
      expect(info.failed).toEqual({ path, problem: 'corrupt' })
      expect(next.db()).toBeNull()
      expect(readFileSync(db)).toEqual(before) // never overwritten
      expect(config.get().vaultPath).toBe(path) // still remembered, so a fix can reopen it
    })

    it('reports a vault from a newer Sprawl', () => {
      const { root, config, vault } = setup()
      const path = join(root, 'Vault')
      vault.open(path)
      vault.db()!.sqlite.pragma('user_version = 9999')
      vault.close()
      const next = new VaultService({ config, documentsDir: root, envVault: null })
      services.push(next)
      expect(next.restore().failed).toEqual({ path, problem: 'newer' })
    })

    it('reports a broken SPRAWL_VAULT too', () => {
      const root = tempDir()
      const envVault = join(root, 'env-vault')
      mkdirSync(envVault)
      writeFileSync(join(envVault, 'sprawl.db'), 'junk '.repeat(500))
      const { vault } = setup(envVault)
      expect(vault.restore().failed).toEqual({ path: envVault, problem: 'corrupt' })
    })

    it('points Open backup folder at backups/, or the vault folder when there are none', () => {
      const { path, next } = corruptVault()
      expect(next.backupFolder()).toBeNull() // nothing failed yet
      next.restore()
      expect(next.backupFolder()).toBe(path)
      mkdirSync(join(path, 'backups'))
      expect(next.backupFolder()).toBe(join(path, 'backups'))
    })

    it('clears the failure once another vault opens', () => {
      const { root, config, next } = corruptVault()
      next.restore()
      const other = join(root, 'Other')
      expect(next.open(other).failed).toBeNull()
      expect(next.backupFolder()).toBeNull()
      expect(config.get().vaultPath).toBe(other)
    })
  })
})

describe('vaultProblem', () => {
  const coded = (code: string) => Object.assign(new Error(code), { code })

  it('calls a busy, locked or unreadable database locked', () => {
    for (const code of [
      'SQLITE_BUSY',
      'SQLITE_LOCKED',
      'SQLITE_CANTOPEN',
      'SQLITE_IOERR_LOCK',
      'SQLITE_READONLY',
      'EBUSY',
      'EPERM',
      'EACCES',
    ]) {
      expect(vaultProblem(coded(code)), code).toBe('locked')
    }
  })

  it('calls anything else corrupt', () => {
    for (const err of [coded('SQLITE_NOTADB'), coded('SQLITE_CORRUPT'), new Error('?'), null]) {
      expect(vaultProblem(err)).toBe('corrupt')
    }
  })

  it('tells a vault from a newer Sprawl apart', () => {
    expect(vaultProblem(new NewerVaultError(9, 3))).toBe('newer')
  })
})
