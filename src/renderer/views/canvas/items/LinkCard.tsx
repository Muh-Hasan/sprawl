import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { IconExternalLink } from '@tabler/icons-react'
import type { CanvasItem, LinkPreview } from '@shared/types'
import { IconButton } from '@/components/IconButton'
import { SiteIcon } from '@/components/SiteIcon'
import { leaveGhost } from '@/lib/ghost'
import { domainOf, linkLabel } from '@/lib/urls'
import { cn } from '@/lib/utils'
import { useCanvasStore } from '@/stores/canvasStore'
import { useLinkPreview } from '@/stores/previewStore'
import { useSelectionStore } from '@/stores/selectionStore'
import { takeFresh, takeRemoved } from '../fresh'
import { openLink, setLinkLabel } from '../links'
import { LINK_IMAGE_H, linkSize } from '../ops'
import { LIFT, OUTLINE } from './cardStyles'

interface LinkCardProps {
  item: CanvasItem
  /** Below 40% zoom: no shadow, domain or open button, to stay fast. */
  simplified: boolean
}

/** The site's icon, or the domain's letter, in a 28px `--muted` square (UI_SPEC §4.8). */
export function DomainSquare({ url, iconUrl }: { url: string | null; iconUrl?: string | null }) {
  return (
    <SiteIcon
      data-testid="link-card-letter"
      url={url}
      iconUrl={iconUrl}
      className="size-7 rounded-[7px] text-xs"
      iconClassName="size-4"
    />
  )
}

/**
 * The page's preview image, loaded from the web as the card shows it. When it can't load
 * (offline), the site's icon sits in its place so the card keeps its size.
 *
 * It covers its box, centered, but not with `object-fit: cover`: Chromium draws a cropped image
 * without mipmaps, so a big one shrunk to the card (1200px into 260) comes out jagged. The whole
 * image is drawn instead, sized by its longer side, and the box's overflow crops it.
 */
function PreviewImage({ src, url, iconUrl }: { src: string; url: string; iconUrl: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  // Wider than the box: as tall as it, cropped at the sides. Else as wide, cropped top and bottom.
  const [wide, setWide] = useState(false)
  return (
    <div
      className="relative grid shrink-0 place-items-center overflow-hidden bg-muted"
      style={{ height: LINK_IMAGE_H }}
    >
      {failed === src ? (
        <SiteIcon
          data-testid="link-card-image-fallback"
          url={url}
          iconUrl={iconUrl}
          className="size-10 rounded-[10px] bg-border text-base"
          iconClassName="size-6"
        />
      ) : (
        <img
          data-testid="link-card-image"
          src={src}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const img = e.currentTarget
            const box = img.parentElement!
            setWide(img.naturalWidth * box.clientHeight > img.naturalHeight * box.clientWidth)
          }}
          onError={() => setFailed(src)}
          className={cn(
            'absolute top-1/2 left-1/2 max-w-none -translate-1/2',
            wide ? 'h-full w-auto' : 'h-auto w-full',
          )}
        />
      )}
    </div>
  )
}

/**
 * Keeps a link card the size its preview needs (the rich card once the page has an image). Not
 * an undo step: it follows the page, not something the user did.
 */
function useFitPreview(item: CanvasItem, preview: LinkPreview | null | undefined): void {
  const { w, h } = linkSize(preview)
  const known = preview !== undefined
  const dragging = useSelectionStore((s) => s.transient?.has(item.id) ?? false)
  useEffect(() => {
    if (!known || dragging || (item.w === w && item.h === h)) return
    useCanvasStore.getState().apply([{ op: 'update', id: item.id, patch: { w, h } }], {
      record: false,
    })
  }, [known, dragging, item.id, item.w, item.h, w, h])
}

/**
 * The label while it's edited (a double-click, or the menu's Edit label). Enter or clicking
 * away saves it as one `canvas.apply`, Esc puts the old one back; an empty label goes back to
 * showing the address.
 */
function LabelInput({ item, placeholder }: { item: CanvasItem; placeholder: string }) {
  const done = useRef(false)
  const finish = (value: string | null): void => {
    if (done.current) return
    done.current = true
    if (value !== null) setLinkLabel(item.id, value)
    const sel = useSelectionStore.getState()
    if (sel.editing === item.id) sel.setEditing(null)
  }
  // Not `autoFocus`: focusing would scroll the overflow-hidden canvas (see CardTitle).
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [])
  return (
    <input
      ref={input}
      data-testid="link-card-label-input"
      aria-label="Link label"
      defaultValue={item.title ?? ''}
      placeholder={placeholder}
      spellCheck={false}
      maxLength={1000}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(e.currentTarget.value)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          finish(null)
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="block w-full min-w-0 bg-transparent p-0 text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground"
    />
  )
}

/**
 * A link card (UI_SPEC §4.8): the site's icon, the label (the page's title, or the address,
 * until it's given one) and the domain; with the page's preview image and description above and
 * below the label when it has an image. A click selects it; Ctrl+click (the select gestures) or
 * the open button on hover opens it in the browser, and a double-click edits the label.
 */
export const LinkCard = memo(function LinkCard({ item, simplified }: LinkCardProps) {
  const selected = useSelectionStore((s) => s.selected.has(item.id))
  const editing = useSelectionStore((s) => s.editing === item.id)
  const transient = useSelectionStore((s) => s.transient?.get(item.id))
  const dragging = useSelectionStore((s) => s.gesture === 'move' && selected)
  const [fresh, setFresh] = useState(() => takeFresh(item.id))
  const url = item.url ?? ''
  const preview = useLinkPreview(url || null)
  useFitPreview(item, preview)
  const address = linkLabel(url)
  // The page's own title until the card's given a label; the address when it has none.
  const placeholder = preview?.title || address
  const label = item.title || placeholder
  const image = preview?.imageUrl ?? null
  const iconUrl = preview?.iconUrl ?? null
  const rect = transient ?? item

  // A deleted card leaves a still copy behind that shrinks away (DESIGN_SYSTEM §6).
  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return
      const parent = el.parentElement
      return () => {
        if (takeRemoved(item.id)) leaveGhost(el, parent, 'card')
      }
    },
    [item.id],
  )

  return (
    <div
      ref={setRef}
      data-testid="link-card"
      data-card-id={item.id}
      data-selected={selected || undefined}
      data-dragging={dragging || undefined}
      data-fresh={fresh || undefined}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'card-pop') setFresh(false)
      }}
      data-rich={image ? true : undefined}
      className={cn(
        'group absolute rounded-xl border border-border bg-card',
        image ? 'flex flex-col overflow-hidden' : 'flex items-center gap-2.5 px-3',
        OUTLINE,
        !simplified && 'shadow-(--shadow-card)',
        !simplified && LIFT,
        dragging &&
          '-translate-y-1 scale-[1.02] opacity-95 shadow-(--shadow-lift) motion-reduce:translate-y-0 motion-reduce:scale-100',
        selected ? 'outline-selection' : 'outline-transparent',
      )}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: item.z }}
    >
      {image ? (
        <>
          <PreviewImage src={image} url={url} iconUrl={iconUrl} />
          <span className="flex min-w-0 flex-1 flex-col px-3 py-2.5">
            {editing ? (
              <LabelInput item={item} placeholder={placeholder} />
            ) : (
              <span data-testid="link-card-label" className="truncate text-xs font-medium">
                {label}
              </span>
            )}
            {preview?.description && (
              <span
                data-testid="link-card-description"
                className="mt-0.5 line-clamp-2 text-2xs font-normal text-muted-foreground"
              >
                {preview.description}
              </span>
            )}
            <span className="mt-2 flex min-w-0 items-center gap-1.5 pr-7">
              <SiteIcon
                url={url}
                iconUrl={iconUrl}
                className="size-4 rounded-[4px] text-[10px]"
                iconClassName="size-3"
              />
              <span
                data-testid="link-card-domain"
                className="truncate text-2xs font-normal text-subtle-foreground"
              >
                {domainOf(url)}
              </span>
            </span>
          </span>
        </>
      ) : (
        <>
          <DomainSquare url={url} iconUrl={iconUrl} />
          <span className="flex min-w-0 flex-1 flex-col">
            {editing ? (
              <LabelInput item={item} placeholder={placeholder} />
            ) : (
              <span data-testid="link-card-label" className="truncate text-xs font-medium">
                {label}
              </span>
            )}
            {!simplified && (
              <span
                data-testid="link-card-domain"
                className="truncate text-2xs font-normal text-subtle-foreground"
              >
                {domainOf(url)}
              </span>
            )}
          </span>
        </>
      )}
      {!simplified && !editing && (
        <IconButton
          data-testid="link-card-open"
          data-card-action
          icon={IconExternalLink}
          label="Open link"
          shortcut="Ctrl+Click"
          tooltipSide="top"
          size="sm"
          className={cn(
            'shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100',
            image ? 'absolute right-1.5 bottom-1.5' : '-mr-1.5',
          )}
          onClick={() => openLink(url)}
        />
      )}
    </div>
  )
})
