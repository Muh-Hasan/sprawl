import { useMemo, useRef, useState } from 'react'
import { IconSearch } from '@tabler/icons-react'
import { Command as CommandPrimitive } from 'cmdk'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ShortcutKbd } from '@/components/ShortcutKbd'
import { Command, CommandEmpty, CommandGroup, CommandList } from '@/components/ui/command'
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { useCanvasStore } from '@/stores/canvasStore'
import { useSidebarStore } from '@/stores/sidebarStore'
import { useUiStore } from '@/stores/uiStore'
import type { SearchKind, SearchResult } from '@shared/types'
import { matchCommands, newNote, paletteCommands } from './commands'
import { openResult } from './openResult'
import { CommandResult, DrawingResult, LogResult, NoteResult } from './PaletteRows'
import { parseQuery, resultValue } from './paletteQuery'
import { useSearchResults } from './useSearchResults'

const PLACEHOLDER = 'Search notes, drawings and the log, or type > for commands'

/** The result groups, in order (PRODUCT §3.6). */
const GROUPS: { kind: SearchKind; heading: string }[] = [
  { kind: 'note', heading: 'Notes' },
  { kind: 'drawing', heading: 'Drawings' },
  { kind: 'log', heading: 'Log' },
]

/** Group headings: 12px 500 in `--subtle-foreground`. */
const GROUP =
  'p-0 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:text-subtle-foreground'

function ResultRow({ result, onSelect }: { result: SearchResult; onSelect(): void }) {
  switch (result.kind) {
    case 'note':
      return <NoteResult hit={result} onSelect={onSelect} />
    case 'drawing':
      return <DrawingResult hit={result} onSelect={onSelect} />
    case 'log':
      return <LogResult hit={result} onSelect={onSelect} />
  }
}

function Hint({ keys, children }: { keys: string; children: React.ReactNode }) {
  return (
    <span>
      <kbd className="font-mono text-kbd text-muted-foreground">{keys}</kbd> {children}
    </span>
  )
}

/**
 * What the palette shows while open: the input, the notes, drawings and log entries found, and
 * the commands. It mounts with the
 * dialog, so each opening starts empty.
 */
function PaletteBody({ onRun }: { onRun(fn: () => void): void }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const { commandsOnly, term } = parseQuery(query)
  const results = useSearchResults(term, !commandsOnly)
  const showDone = useCanvasStore((s) => s.showDone)
  const sidebarCollapsed = useSidebarStore((s) => s.collapsed)
  const commands = useMemo(
    () => matchCommands(paletteCommands({ showDone, sidebarCollapsed }), term),
    [showDone, sidebarCollapsed, term],
  )
  const values = [...results.map(resultValue), ...commands.map((c) => `command:${c.id}`)]
  // A new query (or results that no longer hold the selection) selects the first result.
  const value = values.includes(selected) ? selected : (values[0] ?? '')
  const canCreate = !commandsOnly && term !== ''

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key !== 'Enter' || values.length > 0 || !canCreate) return
    e.preventDefault()
    onRun(() => newNote(term))
  }

  return (
    <Command
      shouldFilter={false}
      loop
      value={value}
      onValueChange={setSelected}
      onKeyDown={onKeyDown}
      className="h-auto rounded-none bg-transparent text-foreground"
    >
      <div className="flex h-[60px] items-center gap-3 border-b border-border px-5">
        <IconSearch aria-hidden className="size-5 shrink-0 text-muted-foreground" stroke={1.75} />
        <CommandPrimitive.Input
          data-testid="palette-input"
          aria-label="Search notes or run a command"
          value={query}
          onValueChange={(q) => {
            setQuery(q)
            setSelected('')
          }}
          placeholder={PLACEHOLDER}
          className="h-10 min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none placeholder:text-subtle-foreground"
        />
        <ShortcutKbd>Esc</ShortcutKbd>
      </div>
      {/* The padding goes on the sizer, which cmdk measures for the list's height. */}
      <CommandList className="max-h-[min(460px,60vh)] scroll-py-2 [&>[cmdk-list-sizer]]:p-2">
        <CommandEmpty
          data-testid="palette-empty"
          className="px-3 py-10 text-center text-sm text-muted-foreground"
        >
          {canCreate ? (
            <>
              Nothing matches. Press <ShortcutKbd>Enter</ShortcutKbd> to create a note called “
              {term}”.
            </>
          ) : (
            'No commands match.'
          )}
        </CommandEmpty>
        {GROUPS.map(({ kind, heading }) => {
          const rows = results.filter((r) => r.kind === kind)
          if (rows.length === 0) return null
          return (
            <CommandGroup key={kind} heading={heading} className={GROUP}>
              {rows.map((result) => (
                <ResultRow
                  key={result.id}
                  result={result}
                  onSelect={() => onRun(() => openResult(result))}
                />
              ))}
            </CommandGroup>
          )
        })}
        {commands.length > 0 && (
          <CommandGroup heading="Commands" className={GROUP}>
            {commands.map((command) => (
              <CommandResult
                key={command.id}
                command={command}
                onSelect={() => onRun(command.run)}
              />
            ))}
          </CommandGroup>
        )}
      </CommandList>
      <div className="flex h-10 items-center gap-4 border-t border-border px-4 text-2xs text-subtle-foreground">
        <Hint keys="↑↓">move</Hint>
        <Hint keys="Enter">open</Hint>
        <Hint keys="Esc">close</Hint>
        <span className="ml-auto">
          Type <kbd className="font-mono text-kbd text-muted-foreground">&gt;</kbd> for commands
          only
        </span>
      </div>
    </Command>
  )
}

/**
 * The command palette (UI_SPEC §8): Ctrl+K or the sidebar's search box. It finds notes, drawings
 * and log entries by any word in them, and runs commands; `>` lists commands only (PRODUCT §3.6).
 */
export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen)
  const setOpen = useUiStore((s) => s.setPaletteOpen)
  // Set when a result ran, so closing leaves focus where the result put it (a new card's text).
  const ran = useRef(false)
  // What had focus before it opened (the editor, a rail button). There's no dialog trigger for
  // Radix to go back to, so Esc puts focus back here.
  const returnTo = useRef<HTMLElement | null>(null)

  const onRun = (fn: () => void): void => {
    ran.current = true
    setOpen(false)
    // Once the dialog has let go of focus, so whatever the result focuses keeps it.
    requestAnimationFrame(fn)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPortal>
        <DialogOverlay className="bg-overlay backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          data-testid="palette"
          onOpenAutoFocus={() => {
            const active = document.activeElement
            returnTo.current = active instanceof HTMLElement ? active : null
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (!ran.current) returnTo.current?.focus({ preventScroll: true })
            ran.current = false
            returnTo.current = null
          }}
          className="fixed top-[13vh] left-1/2 z-50 w-[640px] max-w-[calc(100%-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-card shadow-(--shadow-palette) outline-none data-[state=closed]:animate-out data-[state=closed]:animation-duration-[120ms] data-[state=closed]:ease-(--ease-in) data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-98 data-[state=open]:animate-in data-[state=open]:animation-duration-[360ms] data-[state=open]:ease-(--ease-glide) data-[state=open]:fade-in-0 data-[state=open]:zoom-in-96 data-[state=open]:slide-in-from-top-2"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">{PLACEHOLDER}</DialogDescription>
          <PaletteBody onRun={onRun} />
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
