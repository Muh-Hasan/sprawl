import { useEffect, useRef, useState } from 'react'
import { normalizeUrl } from '@/lib/urls'
import { cn } from '@/lib/utils'
import { createLinkIn, useLinkDraft } from '../links'
import { OUTLINE } from './cardStyles'
import { DomainSquare } from './LinkCard'

/**
 * The card the Link tool (L) places where it was clicked (UI_SPEC §4.8): a "Paste a URL" field
 * in a link card's shape. Enter makes the card (a bare "github.com/x" gets https://); a link
 * Sprawl can't open is marked and kept for fixing. Esc, or clicking away with nothing usable,
 * drops it. Nothing is stored until there's a URL.
 */
export function LinkDraft() {
  const rect = useLinkDraft((s) => s.rect)
  if (!rect) return null
  // Keyed by spot, so a second click elsewhere starts afresh.
  return <DraftCard key={`${rect.x},${rect.y}`} />
}

function DraftCard() {
  const rect = useLinkDraft((s) => s.rect)!
  const [value, setValue] = useState('')
  const [invalid, setInvalid] = useState(false)
  const done = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Not `autoFocus`: focusing would scroll the overflow-hidden canvas (see CardTitle).
    input.current?.focus({ preventScroll: true })
  }, [])

  const finish = (url: string | null): void => {
    if (done.current) return
    done.current = true
    useLinkDraft.getState().close()
    if (url) createLinkIn(rect, url)
  }
  const url = normalizeUrl(value)

  return (
    <div
      data-testid="link-draft"
      data-card-editor
      className={cn(
        'absolute flex items-center gap-2.5 rounded-xl border bg-card px-3 shadow-(--shadow-lift) outline-selection',
        OUTLINE,
        invalid ? 'border-destructive' : 'border-border',
      )}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: 1e9 }}
    >
      <DomainSquare url={url} />
      <span className="flex min-w-0 flex-1 flex-col">
        <input
          ref={input}
          data-testid="link-draft-input"
          aria-label="Link URL"
          aria-invalid={invalid || undefined}
          value={value}
          placeholder="Paste a URL"
          spellCheck={false}
          maxLength={4096}
          onChange={(e) => {
            setValue(e.target.value)
            setInvalid(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (url) finish(url)
              else if (value.trim()) setInvalid(true)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              finish(null)
            }
          }}
          onBlur={() => finish(url)}
          className="block w-full min-w-0 bg-transparent p-0 text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground"
        />
        <span
          data-testid="link-draft-hint"
          className={cn(
            'truncate text-2xs font-normal',
            invalid ? 'text-destructive' : 'text-subtle-foreground',
          )}
        >
          {invalid ? 'Only http, https and mailto links' : 'Enter to add'}
        </span>
      </span>
    </div>
  )
}
