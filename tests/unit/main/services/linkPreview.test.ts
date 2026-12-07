import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, type DbHandle } from '../../../../src/main/db/client'
import {
  LinkPreviewService,
  parsePreview,
  PREVIEW_FRESH_MS,
  previewOf,
  type FetchedPage,
} from '../../../../src/main/services/linkPreview'

const PAGE = 'https://example.com/post/1'

const html = (head: string) => `<!doctype html><html><head>${head}</head><body>x</body></html>`

describe('parsePreview', () => {
  it('reads the Open Graph title, description, image and icon', () => {
    const preview = parsePreview(
      html(`
        <title>Fallback</title>
        <meta property="og:title" content="A &amp; B &#8212; &#x2014;">
        <meta property="og:description" content="  Some
          words.  ">
        <meta property="og:image" content="/img/card.png">
        <link rel="shortcut icon" href="https://cdn.example.com/fav.png">`),
      PAGE,
    )
    expect(preview).toEqual({
      title: 'A & B — —',
      description: 'Some words.',
      imageUrl: 'https://example.com/img/card.png',
      iconUrl: 'https://cdn.example.com/fav.png',
    })
  })

  it('falls back to Twitter tags, then the title tag and the description meta', () => {
    expect(
      parsePreview(
        html(`<meta name="twitter:title" content='Tweet title'>
              <meta name="twitter:image" content="https://pbs.example.com/i.jpg">`),
        PAGE,
      ),
    ).toMatchObject({ title: 'Tweet title', imageUrl: 'https://pbs.example.com/i.jpg' })
    expect(
      parsePreview(
        html(`<TITLE> Plain
           page </TITLE><meta content="Said here" name="Description">`),
        PAGE,
      ),
    ).toMatchObject({ title: 'Plain page', description: 'Said here', imageUrl: null })
  })

  it('guesses /favicon.ico, and prefers a plain icon to an apple-touch-icon', () => {
    expect(parsePreview(html(''), PAGE).iconUrl).toBe('https://example.com/favicon.ico')
    expect(
      parsePreview(
        html(`<link rel="apple-touch-icon" href="/apple.png"><link rel="icon" href="/i.svg">`),
        PAGE,
      ).iconUrl,
    ).toBe('https://example.com/i.svg')
    expect(
      parsePreview(html(`<link rel="apple-touch-icon-precomposed" href="/apple.png">`), PAGE)
        .iconUrl,
    ).toBe('https://example.com/apple.png')
  })

  it('keeps images and icons only as https', () => {
    const preview = parsePreview(
      html(`<meta property="og:image" content="http://example.com/a.png">
            <link rel="icon" href="data:image/png;base64,AAAA">`),
      'http://example.com/',
    )
    expect(preview.imageUrl).toBeNull()
    expect(preview.iconUrl).toBeNull()
  })

  it('resolves against <base href>, and reads meta tags in the body after the head', () => {
    const preview = parsePreview(
      `<head><base href="https://static.example.com/s/"><meta property="og:image" content="a.png">
       <title>Head</title></head><body><meta property="og:image" content="b.png">
       <meta property="og:title" content="Body title"><svg><title>Icon</title></svg></body>`,
      PAGE,
    )
    expect(preview.imageUrl).toBe('https://static.example.com/s/a.png')
    expect(preview.title).toBe('Body title')
  })

  it('cuts a long title and description', () => {
    const preview = parsePreview(
      html(`<meta property="og:title" content="${'t'.repeat(400)}">
            <meta property="og:description" content="${'d'.repeat(600)}">`),
      PAGE,
    )
    expect(preview.title).toHaveLength(300)
    expect(preview.title?.endsWith('…')).toBe(true)
    expect(preview.description).toHaveLength(500)
  })
})

describe('previewOf', () => {
  const page = (p: Partial<FetchedPage>): FetchedPage => ({
    url: PAGE,
    ok: true,
    contentType: 'text/html; charset=utf-8',
    html: html('<title>T</title>'),
    ...p,
  })

  it('reads an html page, shows an image link as its own image, and nothing else', () => {
    expect(previewOf(page({})).title).toBe('T')
    expect(previewOf(page({ contentType: 'image/png', html: '' })).imageUrl).toBe(PAGE)
    expect(previewOf(page({ contentType: 'application/pdf' })).title).toBeNull()
    expect(previewOf(page({ ok: false })).title).toBeNull()
  })
})

describe('LinkPreviewService', () => {
  let handle: DbHandle
  let now = 1_000
  const pages = new Map<string, FetchedPage | null>()
  const fetchPage = vi.fn((url: string) => Promise.resolve(pages.get(url) ?? null))
  let service: LinkPreviewService

  const ok = (head: string): FetchedPage => ({
    url: PAGE,
    ok: true,
    contentType: 'text/html',
    html: html(head),
  })

  beforeEach(() => {
    handle = openDatabase(':memory:')
    now = 1_000
    pages.clear()
    fetchPage.mockClear()
    service = new LinkPreviewService({ db: () => handle, fetchPage, now: () => now })
  })
  afterEach(() => handle.close())

  it('fetches a page once and keeps its preview for a week', async () => {
    pages.set(PAGE, ok('<meta property="og:title" content="First">'))
    expect((await service.preview(PAGE))?.title).toBe('First')

    pages.set(PAGE, ok('<meta property="og:title" content="Second">'))
    now += PREVIEW_FRESH_MS - 1
    expect((await service.preview(PAGE))?.title).toBe('First')
    expect(fetchPage).toHaveBeenCalledTimes(1)

    now += 1
    expect((await service.preview(PAGE))?.title).toBe('Second')
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it('asks once for a page asked for twice at the same time', async () => {
    pages.set(PAGE, ok('<title>T</title>'))
    const [a, b] = await Promise.all([service.preview(PAGE), service.preview(PAGE)])
    expect(a).toEqual(b)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('stores nothing for a page it cannot reach, and keeps the old preview then', async () => {
    expect(await service.preview(PAGE)).toBeNull()
    expect(handle.sqlite.prepare('SELECT count(*) AS n FROM link_previews').get()).toEqual({ n: 0 })

    pages.set(PAGE, ok('<title>Kept</title>'))
    await service.preview(PAGE)
    pages.set(PAGE, null)
    now += PREVIEW_FRESH_MS
    expect((await service.preview(PAGE))?.title).toBe('Kept')
  })

  it('remembers a page that says nothing, so it is not asked every time', async () => {
    pages.set(PAGE, { url: PAGE, ok: false, contentType: 'text/html', html: '' })
    expect(await service.preview(PAGE)).toBeNull()
    expect(await service.preview(PAGE)).toBeNull()
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('never fetches a mailto', async () => {
    expect(await service.preview('mailto:a@example.com')).toBeNull()
    expect(fetchPage).not.toHaveBeenCalled()
  })

  it('treats a fetch that throws as unreachable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failing = new LinkPreviewService({
      db: () => handle,
      fetchPage: () => Promise.reject(new Error('boom')),
    })
    expect(await failing.preview(PAGE)).toBeNull()
    warn.mockRestore()
  })
})
