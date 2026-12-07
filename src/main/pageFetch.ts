import { session } from 'electron'
import type { FetchedPage } from './services/linkPreview'

/** How long a page gets to answer, and the most of it that's read. */
const TIMEOUT_MS = 8000
const MAX_BYTES = 2 * 1024 * 1024

/**
 * Fetches the start of a page for its link preview (ARCHITECTURE §2). It goes through its own
 * in-memory session, so it never sends or keeps cookies and nothing about the user goes with it;
 * Chromium's network stack keeps the system proxy. Reading stops once the head has ended and
 * Open Graph tags were seen, or at 2 MB (YouTube's head alone is over 1 MB).
 * Resolves to null when the page can't be reached.
 */
export async function fetchPage(url: string): Promise<FetchedPage | null> {
  const ses = session.fromPartition('sprawl-previews')
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const res = await ses.fetch(url, {
      signal: abort.signal,
      credentials: 'omit',
      redirect: 'follow',
      headers: { accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
    })
    const contentType = res.headers.get('content-type') ?? ''
    const page = { url: res.url || url, ok: res.ok, contentType, html: '' }
    if (!res.ok || !/html/i.test(contentType) || !res.body) {
      await res.body?.cancel()
      return page
    }
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    // What's read so far as Latin-1: enough to spot tags, whatever the page's encoding.
    let seen = ''
    while (seen.length < MAX_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      seen += Buffer.from(value).toString('latin1')
      // A few sites (YouTube) put their Open Graph tags in the body: read on for them.
      if (/<\/head\s*>/i.test(seen) && /<meta[^>]+property\s*=\s*["']?og:/i.test(seen)) break
    }
    await reader.cancel().catch(() => {})
    const bytes = Buffer.concat(chunks)
    return { ...page, html: decode(bytes, contentType) }
  } catch (err) {
    console.warn('[previews] could not fetch a page', (err as Error).message)
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** The page's text, in the charset its header or `<meta charset>` names (UTF-8 otherwise). */
function decode(bytes: Buffer, contentType: string): string {
  const sniff = bytes.subarray(0, 2048).toString('latin1')
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(sniff)?.[1] ??
    'utf-8'
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}
