import { useEffect } from 'react'
import { create } from 'zustand'
import type { LinkPreview } from '@shared/types'

/**
 * Link previews by URL (ARCHITECTURE §2): asked of main once per URL per session, when a link
 * card or a note link first shows it. `undefined` while it's being fetched, null when the page
 * says nothing or can't be reached.
 */
interface PreviewState {
  byUrl: ReadonlyMap<string, LinkPreview | null>
}

export const usePreviewStore = create<PreviewState>()(() => ({ byUrl: new Map() }))

const asked = new Set<string>()

function request(url: string): void {
  if (asked.has(url)) return
  asked.add(url)
  const settle = (preview: LinkPreview | null): void =>
    usePreviewStore.setState((s) => ({ byUrl: new Map(s.byUrl).set(url, preview) }))
  window.sprawl.links.preview(url).then(settle, (err: unknown) => {
    console.error('[links] preview failed', err)
    settle(null)
  })
}

/** The preview of `url` (fetched on first use); undefined until it's known. */
export function useLinkPreview(url: string | null): LinkPreview | null | undefined {
  const web = url !== null && /^https?:/i.test(url)
  const preview = usePreviewStore((s) => (web ? s.byUrl.get(url) : null))
  useEffect(() => {
    if (web) request(url)
  }, [web, url])
  return preview
}

/** Forgets what's been fetched (tests). */
export function resetPreviews(): void {
  asked.clear()
  usePreviewStore.setState({ byUrl: new Map() })
}
