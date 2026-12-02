import { IconNotebook, IconScribble, type TablerIcon } from '@tabler/icons-react'
import type { DrawingSearchHit, LogSearchHit, NoteSearchHit, SearchSpan } from '@shared/types'
import { ShortcutKbd } from '@/components/ShortcutKbd'
import { CommandItem } from '@/components/ui/command'
import { NOTE_COLOR_CLASSES } from '@/lib/noteColors'
import { cn } from '@/lib/utils'
import { useClockStore } from '@/stores/clockStore'
import type { PaletteCommand } from './commands'
import { logWhen, noteContext, resultValue } from './paletteQuery'

/** A result row (UI_SPEC §8): 44px, 10px radius, `--muted` when selected. */
const ROW =
  'h-11 gap-3 rounded-[10px] px-3 py-0 text-base data-[selected=true]:bg-muted data-[selected=true]:text-foreground'

/** Text with the words that matched the query picked out (PRODUCT §3.6). */
function Marked({ spans }: { spans: SearchSpan[] }) {
  return spans.map((span, i) =>
    span.hit ? (
      <mark key={i} className="rounded-[3px] bg-foreground/12 text-foreground">
        {span.text}
      </mark>
    ) : (
      span.text
    ),
  )
}

/** A result's title, in 500 (muted "Untitled" when empty), then its snippet, truncated. */
function TitleAndSnippet({
  spans,
  untitled,
  snippet,
}: {
  spans: SearchSpan[]
  untitled: string
  snippet: SearchSpan[]
}) {
  return (
    <>
      <span
        className={cn(
          'max-w-[60%] shrink-0 truncate font-medium',
          spans.length > 0 ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        {spans.length > 0 ? <Marked spans={spans} /> : untitled}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-subtle-foreground">
        <Marked spans={snippet} />
      </span>
    </>
  )
}

/** The 20px slot a note's swatch takes, holding a 16px icon for drawings and log entries. */
function KindIcon({ icon: Icon }: { icon: TablerIcon }) {
  return <Icon aria-hidden className="mx-0.5 size-4 shrink-0 text-muted-foreground" stroke={1.75} />
}

const Context = ({ children }: { children: string }) => (
  <span className="shrink-0 text-2xs text-subtle-foreground">{children}</span>
)

/** A note result: its color, title, snippet (or first line) and where it stands. */
export function NoteResult({ hit, onSelect }: { hit: NoteSearchHit; onSelect(): void }) {
  const now = useClockStore((s) => s.now)
  return (
    <CommandItem
      value={resultValue(hit)}
      data-testid={`palette-note-${hit.id}`}
      onSelect={onSelect}
      className={ROW}
    >
      <span
        aria-hidden
        className={cn('mx-1 size-3 shrink-0 rounded-[4px]', NOTE_COLOR_CLASSES[hit.color].swatch)}
      />
      <TitleAndSnippet spans={hit.titleSpans} untitled="Untitled" snippet={hit.snippet} />
      <Context>{noteContext(hit, now)}</Context>
    </CommandItem>
  )
}

/** A drawing result: its title, the text drawn around the match, and where it lives. */
export function DrawingResult({ hit, onSelect }: { hit: DrawingSearchHit; onSelect(): void }) {
  return (
    <CommandItem
      value={resultValue(hit)}
      data-testid={`palette-drawing-${hit.id}`}
      onSelect={onSelect}
      className={ROW}
    >
      <KindIcon icon={IconScribble} />
      <TitleAndSnippet spans={hit.titleSpans} untitled="Untitled drawing" snippet={hit.snippet} />
      <Context>{hit.onCanvas ? 'Canvas' : 'List'}</Context>
    </CommandItem>
  )
}

/** A log entry result: its text around the match, and when it was written. */
export function LogResult({ hit, onSelect }: { hit: LogSearchHit; onSelect(): void }) {
  const now = useClockStore((s) => s.now)
  return (
    <CommandItem
      value={resultValue(hit)}
      data-testid={`palette-log-${hit.id}`}
      onSelect={onSelect}
      className={ROW}
    >
      <KindIcon icon={IconNotebook} />
      <span className="min-w-0 flex-1 truncate text-foreground/90">
        <Marked spans={hit.snippet} />
      </span>
      <Context>{logWhen(hit.day, hit.at, now)}</Context>
    </CommandItem>
  )
}

/** A command: its icon in a 28px tile, the label and its keys. */
export function CommandResult({
  command,
  onSelect,
}: {
  command: PaletteCommand
  onSelect(): void
}) {
  const Icon = command.icon
  return (
    <CommandItem
      value={`command:${command.id}`}
      data-testid={`palette-command-${command.id}`}
      onSelect={onSelect}
      className={cn(ROW, 'text-foreground/90')}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon aria-hidden className="size-4 text-muted-foreground" stroke={1.75} />
      </span>
      <span className="flex-1 truncate">{command.label}</span>
      {command.keys && (
        <span className="flex gap-1">
          {command.keys.map((key) => (
            <ShortcutKbd key={key} className="min-w-[22px] justify-center">
              {key}
            </ShortcutKbd>
          ))}
        </span>
      )}
    </CommandItem>
  )
}
