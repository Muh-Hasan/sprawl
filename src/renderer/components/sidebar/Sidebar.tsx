import { IconLayoutSidebar, IconPlus, IconSearch } from '@tabler/icons-react'
import { LayoutGroup, motion } from 'motion/react'
import { useId } from 'react'
import markLight from '@/assets/brand/sprawl-mark-light.svg'
import { IconButton } from '@/components/IconButton'
import { ShortcutKbd } from '@/components/ShortcutKbd'
import { Button } from '@/components/ui/button'
import {
  NEW_NOTE_SHORTCUT,
  PALETTE_SHORTCUT,
  shortcutHint,
  shortcutLabel,
  SIDEBAR_SHORTCUT,
  type Shortcut,
} from '@/lib/shortcuts'
import { SPRING } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useSidebarStore } from '@/stores/sidebarStore'
import { useUiStore } from '@/stores/uiStore'
import { newNote } from '@/views/search/commands'
import { CollapsedSidebar } from './CollapsedSidebar'
import { OverdueBadge } from './OverdueBadge'
import { PinnedNotes, RecentNotes } from './SidebarNotes'
import { HELP_ITEM, SETTINGS_ITEM, VIEW_ITEMS, type SidebarItem } from './sidebarItems'
import { useOverdueCount } from './useSidebarData'

/**
 * The active row's background: one highlight that slides to the row picked, views and Settings
 * alike (DESIGN_SYSTEM §6).
 */
export function RowHighlight({ id }: { id: string }) {
  return (
    <motion.span
      aria-hidden
      layoutId={id}
      transition={SPRING.snappy}
      style={{ borderRadius: 8 }}
      className="pointer-events-none absolute inset-0 bg-muted"
    />
  )
}

/** A view row (UI_SPEC §2): icon, label, and the shortcut (or the List's overdue badge). */
function ViewRow({ item }: { item: SidebarItem }) {
  const active = useUiStore((s) => s.view === item.view)
  const setView = useUiStore((s) => s.setView)
  const Icon = item.icon
  return (
    <Button
      variant="ghost"
      data-testid={`sidebar-${item.view}`}
      data-active={active || undefined}
      aria-current={active ? 'page' : undefined}
      onClick={() => setView(item.view)}
      className="relative h-9 w-full justify-start gap-3 rounded-lg pr-2.5 pl-3 text-sm font-medium text-muted-foreground hover:text-foreground data-active:text-foreground data-active:hover:bg-transparent dark:data-active:hover:bg-transparent"
    >
      {active && <RowHighlight id="sidebar-view" />}
      <Icon stroke={1.75} className="relative size-[19px]" />
      <span className="relative flex-1 text-left">{item.label}</span>
      <span className="relative">
        {item.view === 'list' ? (
          <ListHint shortcut={item.shortcut} />
        ) : (
          <RowHint s={item.shortcut} />
        )}
      </span>
    </Button>
  )
}

function RowHint({ s }: { s: Shortcut }) {
  return (
    <span className="font-mono text-kbd font-normal text-subtle-foreground">{shortcutHint(s)}</span>
  )
}

/** The overdue badge takes the shortcut's place while anything is overdue. */
function ListHint({ shortcut }: { shortcut: Shortcut }) {
  const count = useOverdueCount()
  return count > 0 ? <OverdueBadge count={count} /> : <RowHint s={shortcut} />
}

/** Help and shortcuts (UI_SPEC §2): a row like the views', but it opens the shortcuts sheet. */
function HelpRow() {
  const Icon = HELP_ITEM.icon
  return (
    <Button
      variant="ghost"
      data-testid="sidebar-help"
      onClick={() => useUiStore.getState().setShortcutsOpen(true)}
      className="h-9 w-full justify-start gap-3 rounded-lg pr-2.5 pl-3 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <Icon stroke={1.75} className="size-[19px]" />
      <span className="flex-1 text-left">{HELP_ITEM.label}</span>
      <RowHint s={HELP_ITEM.shortcut} />
    </Button>
  )
}

/** The open sidebar (UI_SPEC §2): 248px, labelled, with Pinned and Recent notes. */
function OpenSidebar() {
  // Its own per mount, so expanding doesn't fly the highlight in from before collapsing.
  const group = useId()
  const toggle = useSidebarStore((s) => s.toggle)
  return (
    <aside
      data-testid="sidebar"
      data-collapsed="false"
      aria-label="Sidebar"
      className="flex h-full w-[248px] shrink-0 flex-col bg-surface"
    >
      <LayoutGroup id={group}>
        <div className="flex h-[52px] shrink-0 items-center gap-2.5 pr-3 pl-4 [-webkit-app-region:drag]">
          <img src={markLight} alt="" aria-hidden className="size-[22px]" draggable={false} />
          <span className="flex-1 font-brand text-base font-semibold tracking-[-0.01em]">
            Sprawl
          </span>
          <IconButton
            data-testid="sidebar-toggle"
            data-keeps-drawing
            icon={IconLayoutSidebar}
            label="Collapse sidebar"
            shortcut={shortcutLabel(SIDEBAR_SHORTCUT)}
            tooltipSide="right"
            onClick={toggle}
            className="size-8 rounded-lg"
          />
        </div>

        <div className="flex shrink-0 flex-col gap-2 px-3 pt-1">
          <Button
            data-testid="sidebar-new-note"
            onClick={() => newNote()}
            className="h-[38px] justify-start gap-2 rounded-[10px] px-3 font-semibold"
          >
            <IconPlus stroke={2} className="size-[18px]" />
            <span className="flex-1 text-left">New note</span>
            <span className="font-mono text-2xs font-medium text-primary-foreground/60">
              {shortcutHint(NEW_NOTE_SHORTCUT)}
            </span>
          </Button>
          <Button
            variant="ghost"
            data-testid="sidebar-search"
            onClick={() => useUiStore.getState().setPaletteOpen(true)}
            className="h-[38px] justify-start gap-2 rounded-[10px] border border-border bg-background font-normal has-[>svg]:pr-2.5 has-[>svg]:pl-3 text-muted-foreground hover:text-foreground"
          >
            <IconSearch stroke={1.75} className="size-[18px]" />
            <span className="min-w-0 flex-1 truncate text-left">Search…</span>
            <ShortcutKbd>{shortcutHint(PALETTE_SHORTCUT)}</ShortcutKbd>
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <nav aria-label="Views" className="flex flex-col gap-0.5 px-2 pt-4">
            {VIEW_ITEMS.map((item) => (
              <ViewRow key={item.view} item={item} />
            ))}
          </nav>
          <PinnedNotes />
          <RecentNotes />
        </div>

        <div className="flex shrink-0 flex-col gap-0.5 border-t border-border p-2">
          <ViewRow item={SETTINGS_ITEM} />
          <HelpRow />
        </div>
      </LayoutGroup>
    </aside>
  )
}

/**
 * The sidebar (UI_SPEC §2): open with labels, or collapsed to a 60px icon rail with tooltips.
 * Ctrl+\ or its toggle button switches, and the choice is remembered.
 */
export function Sidebar() {
  const collapsed = useSidebarStore((s) => s.collapsed)
  // The frame's width glides between the two (DESIGN_SYSTEM §6); each one keeps its own width
  // inside it, so nothing reflows while it runs, and the frame clips what doesn't fit yet.
  return (
    <div
      data-testid="sidebar-frame"
      className={cn(
        'h-full shrink-0 overflow-hidden border-r border-border bg-surface',
        'transition-[width] duration-280 ease-(--ease-glide)',
        collapsed ? 'w-[60px]' : 'w-[248px]',
      )}
    >
      {collapsed ? <CollapsedSidebar /> : <OpenSidebar />}
    </div>
  )
}
