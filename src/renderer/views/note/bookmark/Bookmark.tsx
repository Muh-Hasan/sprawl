import { IconBookmark } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { SiteIcon } from '@/components/SiteIcon'
import { domainOf, linkLabel, normalizeUrl } from '@/lib/urls'
import { useLinkPreview } from '@/stores/previewStore'

/**
 * A bookmark block (UI_SPEC §5.1): a web page as a card, the way Notion shows one. The title,
 * two lines of description and the site's icon and address on the left, the page's image on
 * the right. A click opens the page in the browser. Until it has a URL it's a "Paste a link"
 * field (from the `/` menu).
 */
export function Bookmark({ url }: { url: string }) {
  const preview = useLinkPreview(url)
  const [imageFailed, setImageFailed] = useState(false)
  const image = preview?.imageUrl && !imageFailed ? preview.imageUrl : null
  return (
    <button
      type="button"
      data-testid="bookmark"
      data-rich={preview ? 'true' : undefined}
      contentEditable={false}
      onClick={() => {
        window.sprawl.app.openExternal(url).catch((err: unknown) => {
          console.error('[links] open failed', err)
        })
      }}
      className="my-1 flex h-[104px] w-full overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-border-strong hover:bg-popover"
    >
      <span className="flex min-w-0 flex-1 flex-col justify-between px-4 py-3">
        <span className="flex min-w-0 flex-col gap-1">
          <span data-testid="bookmark-title" className="truncate text-sm font-medium">
            {preview?.title || linkLabel(url)}
          </span>
          {preview?.description && (
            <span
              data-testid="bookmark-description"
              className="line-clamp-2 text-xs leading-[18px] text-muted-foreground"
            >
              {preview.description}
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <SiteIcon
            url={url}
            iconUrl={preview?.iconUrl}
            className="size-4 shrink-0 rounded-[4px] text-[10px]"
            iconClassName="size-3"
          />
          <span data-testid="bookmark-domain" className="truncate text-xs text-subtle-foreground">
            {domainOf(url)}
          </span>
        </span>
      </span>
      {image && (
        <img
          data-testid="bookmark-image"
          src={image}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="h-full w-[34%] max-w-[208px] shrink-0 border-l border-border object-cover"
        />
      )}
    </button>
  )
}

/** The empty bookmark's field: Enter with a URL makes the card, Esc or an empty Enter removes it. */
export function BookmarkInput({
  onUrl,
  onCancel,
}: {
  onUrl: (url: string) => void
  onCancel: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => input.current?.focus({ preventScroll: true }), [])
  return (
    <span
      contentEditable={false}
      className="my-1 flex h-10 w-full items-center gap-2.5 rounded-xl border border-border bg-surface px-3"
    >
      <IconBookmark aria-hidden stroke={1.75} className="size-4 shrink-0 text-muted-foreground" />
      <input
        ref={input}
        data-testid="bookmark-input"
        aria-label="Bookmark link"
        placeholder="Paste a link and press Enter"
        aria-invalid={invalid || undefined}
        onChange={() => setInvalid(false)}
        // The editor mustn't treat these keys as its own (Enter would split the block).
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') onCancel()
          if (e.key !== 'Enter') return
          e.preventDefault()
          const text = e.currentTarget.value
          if (text.trim() === '') return onCancel()
          const url = normalizeUrl(text)
          if (url) onUrl(url)
          else setInvalid(true)
        }}
        onPaste={(e) => e.stopPropagation()}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground aria-invalid:text-destructive"
      />
    </span>
  )
}
