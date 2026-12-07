import type { LinkPreview } from '@shared/types'
import type { DbHandle } from '../db/client'

/** How long a fetched preview is used before the page is asked again. */
export const PREVIEW_FRESH_MS = 7 * 24 * 60 * 60 * 1000

/** The longest title and description kept. */
const MAX_TITLE = 300
const MAX_DESCRIPTION = 500

/** A page as fetched: where it ended up after redirects, its type and its text. */
export interface FetchedPage {
  url: string
  ok: boolean
  contentType: string
  html: string
}

/**
 * Fetches a page's head (ARCHITECTURE §2, link previews). Resolves to null when the page
 * couldn't be reached at all (offline, a timeout), so nothing is stored and it's tried again
 * next time.
 */
export type FetchPage = (url: string) => Promise<FetchedPage | null>

export interface LinkPreviewDeps {
  /** The open vault's database, or null before onboarding. */
  db: () => DbHandle | null
  fetchPage: FetchPage
  now?: () => number
}

interface PreviewRow {
  url: string
  title: string | null
  description: string | null
  image_url: string | null
  icon_url: string | null
  fetched_at: number
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
    }
    return ENTITIES[code.toLowerCase()] ?? whole
  })
}

/** A tag's attributes, names lowercased, values with their entities decoded. */
function attributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>()
  const re = /([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  for (const m of tag.matchAll(re)) {
    const name = m[1]!.toLowerCase()
    if (!attrs.has(name)) attrs.set(name, decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''))
  }
  return attrs
}

function clean(text: string | undefined, max: number): string | null {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return null
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** `href` resolved against `base`, kept only when it's https (the renderer loads nothing else). */
function httpsUrl(href: string | undefined, base: string): string | null {
  if (!href) return null
  try {
    const u = new URL(href.trim(), base)
    return u.protocol === 'https:' && u.href.length <= 4096 ? u.href : null
  } catch {
    return null
  }
}

/**
 * What a page's `<head>` says about it: the Open Graph or Twitter title, description and image
 * (the `<title>` and `description` meta as a fallback) and its icon (`/favicon.ico` when it names
 * none). Images and icons are kept only as https URLs.
 */
export function parsePreview(html: string, pageUrl: string): LinkPreview {
  const headEnd = html.search(/<\/head\s*>/i)
  const head = headEnd >= 0 ? html.slice(0, headEnd) : html
  // Meta tags from the whole page, the head's first: a few sites (YouTube) put theirs in the body.
  const meta = new Map<string, string>()
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(tag)
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase()
    const content = attrs.get('content')
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content)
  }
  const base =
    httpsUrl(
      head.match(/<base\b[^>]*>/i)?.[0].match(/href\s*=\s*["']?([^"'\s>]+)/i)?.[1],
      pageUrl,
    ) ?? pageUrl
  const titleTag = head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]

  let icon: string | null = null
  let touchIcon: string | null = null
  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(tag)
    const rel = (attrs.get('rel') ?? '').toLowerCase().split(/\s+/)
    if (!icon && rel.includes('icon')) icon = httpsUrl(attrs.get('href'), base)
    if (!touchIcon && rel.some((r) => r.startsWith('apple-touch-icon'))) {
      touchIcon = httpsUrl(attrs.get('href'), base)
    }
  }

  return {
    title: clean(
      meta.get('og:title') ?? meta.get('twitter:title') ?? decodeEntities(titleTag ?? ''),
      MAX_TITLE,
    ),
    description: clean(
      meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'),
      MAX_DESCRIPTION,
    ),
    imageUrl: httpsUrl(
      meta.get('og:image:secure_url') ??
        meta.get('og:image') ??
        meta.get('og:image:url') ??
        meta.get('twitter:image') ??
        meta.get('twitter:image:src'),
      base,
    ),
    iconUrl: icon ?? touchIcon ?? httpsUrl('/favicon.ico', pageUrl),
  }
}

/** What a fetched page gives: its head's preview, or for an image, the image itself. */
export function previewOf(page: FetchedPage): LinkPreview {
  const empty: LinkPreview = { title: null, description: null, imageUrl: null, iconUrl: null }
  if (!page.ok) return empty
  if (/^image\//i.test(page.contentType))
    return { ...empty, imageUrl: httpsUrl(page.url, page.url) }
  if (!/html/i.test(page.contentType)) return empty
  return parsePreview(page.html, page.url)
}

const isEmpty = (p: LinkPreview): boolean => !p.title && !p.description && !p.imageUrl && !p.iconUrl

/**
 * Link previews (ARCHITECTURE §2): what a web page says about itself, for link cards and note
 * links. Each URL is fetched once and its text kept in `link_previews` for a week; the images
 * aren't stored, the renderer loads them from the web when they're shown. An unreachable page
 * stores nothing, so it's tried again next time.
 */
export class LinkPreviewService {
  private readonly pending = new Map<string, Promise<LinkPreview | null>>()

  constructor(private readonly deps: LinkPreviewDeps) {}

  private handle(): DbHandle {
    const handle = this.deps.db()
    if (!handle) throw new Error('No vault is open')
    return handle
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  /** The preview of an http or https URL, fetched if it's not known or a week old; else null. */
  preview(url: string): Promise<LinkPreview | null> {
    if (!/^https?:/i.test(url)) return Promise.resolve(null)
    const row = this.handle()
      .sqlite.prepare('SELECT * FROM link_previews WHERE url = ?')
      .get(url) as PreviewRow | undefined
    const cached = row ? fromRow(row) : null
    if (row && this.now() - row.fetched_at < PREVIEW_FRESH_MS) return Promise.resolve(cached)

    let job = this.pending.get(url)
    if (!job) {
      job = this.fetchAndStore(url, cached).finally(() => this.pending.delete(url))
      this.pending.set(url, job)
    }
    return job
  }

  private async fetchAndStore(
    url: string,
    cached: LinkPreview | null,
  ): Promise<LinkPreview | null> {
    let page: FetchedPage | null = null
    try {
      page = await this.deps.fetchPage(url)
    } catch (err) {
      console.warn('[previews] fetch failed', err)
    }
    if (!page) return cached
    const preview = previewOf(page)
    const handle = this.deps.db()
    if (handle) {
      handle.sqlite
        .prepare(
          `INSERT INTO link_previews (url, title, description, image_url, icon_url, fetched_at)
           VALUES (@url, @title, @description, @imageUrl, @iconUrl, @fetchedAt)
           ON CONFLICT(url) DO UPDATE SET title = excluded.title,
             description = excluded.description, image_url = excluded.image_url,
             icon_url = excluded.icon_url, fetched_at = excluded.fetched_at`,
        )
        .run({ url, ...preview, fetchedAt: this.now() })
    }
    return isEmpty(preview) ? null : preview
  }
}

function fromRow(row: PreviewRow): LinkPreview | null {
  const preview: LinkPreview = {
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    iconUrl: row.icon_url,
  }
  return isEmpty(preview) ? null : preview
}
