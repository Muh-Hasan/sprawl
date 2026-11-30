import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface TitleInputProps {
  title: string
  /** The new title (Enter or clicking away), or null when Esc put the old one back. */
  onDone(title: string | null): void
  label: string
  testId: string
  className?: string
}

/**
 * A title typed in place of where it shows (a drawing's tile, card or editor bar): it starts
 * with the whole title selected. Enter or clicking away saves, Esc cancels; it ends only once.
 * Keys stay in the field, so the view's shortcuts don't fire while typing.
 */
export function TitleInput({ title, onDone, label, testId, className }: TitleInputProps) {
  const done = useRef(false)
  const finish = (value: string | null): void => {
    if (done.current) return
    done.current = true
    onDone(value)
  }
  // Not `autoFocus`: focusing would scroll an overflow-hidden parent such as the canvas.
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [])
  return (
    <input
      ref={input}
      data-testid={testId}
      aria-label={label}
      defaultValue={title}
      spellCheck={false}
      maxLength={200}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(e.currentTarget.value)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          finish(null)
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className={cn('min-w-0 rounded-[6px] bg-muted px-1 text-foreground outline-none', className)}
    />
  )
}
