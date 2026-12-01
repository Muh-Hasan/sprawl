import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROTOCOL } from '@shared/constants'

/**
 * The Windows integration Electron used to do (ARCHITECTURE §2), by hand: Electrobun has no
 * protocol handler, login item or single-instance lock on Windows. Everything lives under
 * HKCU, so nothing needs admin rights. Every call is best effort: a failure is logged, never
 * thrown (Sprawl still works without toasts or deep links).
 */

function reg(args: string[]): boolean {
  try {
    execFileSync('reg', args, { windowsHide: true, stdio: 'ignore' })
    return true
  } catch (err) {
    console.error('[windows] reg', args.slice(0, 2).join(' '), 'failed', err)
    return false
  }
}

const quote = (s: string): string => `"${s}"`

/**
 * Registers `appId` as a toast sender with its name and icon, so Windows shows Sprawl's toasts
 * (an unregistered AppUserModelId's toasts are dropped).
 */
export function registerAppId(appId: string, displayName: string, iconPath: string | null): void {
  if (process.platform !== 'win32') return
  const key = `HKCU\\Software\\Classes\\AppUserModelId\\${appId}`
  reg(['add', key, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', displayName, '/f'])
  if (iconPath) reg(['add', key, '/v', 'IconUri', '/t', 'REG_SZ', '/d', iconPath, '/f'])
}

/** Makes `sprawl://` links (toast clicks) launch `exe` with the link as its argument. */
export function registerProtocol(exe: string): void {
  if (process.platform !== 'win32') return
  const key = `HKCU\\Software\\Classes\\${PROTOCOL}`
  reg(['add', key, '/ve', '/t', 'REG_SZ', '/d', 'URL:Sprawl', '/f'])
  reg(['add', key, '/v', 'URL Protocol', '/t', 'REG_SZ', '/d', '', '/f'])
  reg([
    'add',
    `${key}\\shell\\open\\command`,
    '/ve',
    '/t',
    'REG_SZ',
    '/d',
    `${quote(exe)} "%1"`,
    '/f',
  ])
}

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'

/** Starts Sprawl at login, hidden in the tray (`--hidden`), or stops doing so. */
export function setOpenAtLogin(open: boolean, exe: string): void {
  if (process.platform !== 'win32') return
  if (open) reg(['add', RUN_KEY, '/v', 'Sprawl', '/t', 'REG_SZ', '/d', `${quote(exe)} --hidden`, '/f'])
  else {
    try {
      execFileSync('reg', ['delete', RUN_KEY, '/v', 'Sprawl', '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      })
    } catch {
      // Not there: nothing to remove.
    }
  }
}

// single instance -----------------------------------------------------------------------------

interface InstanceFile {
  pid: number
  origin: string
  token: string
}

const instanceFile = (userData: string): string => join(userData, 'instance.json')

/**
 * Hands `argv` to a Sprawl already running on this profile. True when it took them (this
 * process should then exit); false when there is none (or it's gone), so this one starts.
 */
export async function handOff(userData: string, argv: readonly string[]): Promise<boolean> {
  const path = instanceFile(userData)
  if (!existsSync(path)) return false
  try {
    const { origin, token } = JSON.parse(readFileSync(path, 'utf8')) as InstanceFile
    const res = await fetch(`${origin}/__instance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sprawl-token': token },
      body: JSON.stringify([...argv]),
      signal: AbortSignal.timeout(1500),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Records this process as the running instance; returns the cleanup for quit. */
export function claimInstance(userData: string, origin: string, token: string): () => void {
  const path = instanceFile(userData)
  const record: InstanceFile = { pid: process.pid, origin, token }
  writeFileSync(path, JSON.stringify(record))
  return () => {
    try {
      const current = JSON.parse(readFileSync(path, 'utf8')) as InstanceFile
      if (current.pid === process.pid) rmSync(path, { force: true })
    } catch {
      // Already gone.
    }
  }
}
