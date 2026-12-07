import type { SuggestionMenuProps } from '@blocknote/react'
import { Fragment, useEffect, useRef } from 'react'
import { MenuShortcut } from '@/components/Menu'
import { cn } from '@/lib/utils'
import type { SlashItem } from './slashItems'

/**
 * The `/` menu (UI_SPEC §5.1), drawn like the `[[` picker and Sprawl's other menus: grouped
 * items with an icon, a title over its subtext, and the block's keys on the right.
 */
export function SlashMenu({ items, selectedIndex, onItemClick }: SuggestionMenuProps<SlashItem>) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])
  return (
    <div
      role="listbox"
      id="bn-suggestion-menu"
      aria-label="Insert a block"
      data-testid="slash-menu"
      className="bn-suggestion-menu flex max-h-[inherit] w-[320px] flex-col rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-(--shadow-popover)"
    >
      <div ref={list} className="min-h-0 overflow-y-auto">
        {items.map((item, i) => (
          <Fragment key={item.key}>
            {item.group !== items[i - 1]?.group && (
              <div
                className={cn(
                  'px-2.5 pb-1 text-xs text-subtle-foreground',
                  i ? 'pt-2.5' : 'pt-1.5',
                )}
              >
                {item.group}
              </div>
            )}
            <button
              type="button"
              role="option"
              id={`bn-suggestion-menu-item-${i}`}
              aria-selected={i === selectedIndex}
              data-index={i}
              data-testid="slash-menu-option"
              data-block={item.key}
              // Keep the editor focused: the menu goes with it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onItemClick?.(item)}
              className={cn(
                'flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left',
                i === selectedIndex ? 'bg-muted' : 'hover:bg-muted',
              )}
            >
              <span className="flex size-4 shrink-0 text-muted-foreground">{item.icon}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{item.title}</span>
                <span className="truncate text-xs text-subtle-foreground">{item.subtext}</span>
              </span>
              {item.badge && <MenuShortcut>{item.badge}</MenuShortcut>}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  )
}
