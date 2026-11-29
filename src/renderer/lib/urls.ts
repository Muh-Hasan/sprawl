import { isAllowedExternalUrl } from '@shared/schemas'

/**
 * Turns what was pasted into "Add link" into a URL Sprawl can open: http, https or mailto. A
 * bare domain ("example.com/x") gets https://. Returns null for anything else.
 */
export function normalizeUrl(text: string): string | null {
  const t = text.trim()
  if (t === '' || /\s/.test(t)) return null
  if (isAllowedExternalUrl(t)) return t
  // Something with a scheme we don't open (file:, javascript:…) stays refused.
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^:/]+:\d/.test(t)) return null
  if (!/^[^/?#]+\.[^/?#]+/.test(t)) return null
  const withScheme = `https://${t}`
  return isAllowedExternalUrl(withScheme) ? withScheme : null
}

/** The domain shown for a link ("github.com"), without "www."; the address for mailto. */
export function domainOf(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol === 'mailto:') return u.pathname
    return u.hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** The letter in a link's square (UI_SPEC §4.8): the domain's first character, uppercased. */
export function domainLetter(url: string): string {
  return (domainOf(url)[0] ?? '?').toUpperCase()
}

/**
 * The link in text pasted on the canvas, which then becomes a link card instead of a note: one
 * http, https or mailto URL, or a `www.` address. A bare "notes.txt" stays text.
 */
export function pastedUrl(text: string): string | null {
  const t = text.trim()
  if (t.length > 4096 || /\s/.test(t)) return null
  if (isAllowedExternalUrl(t)) return t
  return /^www\.[^/?#]+\.[^/?#]+/i.test(t) ? normalizeUrl(t) : null
}

/**
 * What a link card says until it's given a label: the address without its scheme, `www.` or a
 * trailing slash ("github.com/sprawl"), and the address of a mailto.
 */
export function linkLabel(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol === 'mailto:') return u.pathname
    const rest = `${u.pathname}${u.search}${u.hash}`.replace(/\/$/, '')
    let path = rest
    try {
      path = decodeURI(rest)
    } catch {
      // Not valid percent-encoding: show it as it is.
    }
    return `${u.host.replace(/^www\./, '')}${path}`
  } catch {
    return url
  }
}
