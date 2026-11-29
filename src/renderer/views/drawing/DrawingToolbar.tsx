import {
  IconArrowsDiagonal,
  IconArrowsDiagonalMinimize2,
  IconArrowUpRight,
  IconEraser,
  IconLetterT,
  IconOval,
  IconPencil,
  IconPointer,
  IconSquare,
  type TablerIcon,
} from '@tabler/icons-react'
import { HintTooltip } from '@/components/HintTooltip'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  DRAWING_INKS,
  DRAWING_TOOLS,
  type DrawingInk,
  type DrawingInkId,
  type DrawingTool,
  type DrawingToolId,
} from './inks'

const ICONS: Record<DrawingToolId, TablerIcon> = {
  select: IconPointer,
  pen: IconPencil,
  rect: IconSquare,
  ellipse: IconOval,
  arrow: IconArrowUpRight,
  text: IconLetterT,
  eraser: IconEraser,
}

interface DrawingToolbarProps {
  tool: DrawingToolId | null
  ink: DrawingInkId | null
  fullScreen: boolean
  onTool(tool: DrawingTool): void
  onInk(ink: DrawingInk): void
  onFullScreen(): void
  onDone(): void
}

/** Pressing a tool bar button keeps the keyboard in the scene, so Excalidraw's keys still work. */
const keepFocus = (e: React.MouseEvent): void => e.preventDefault()

const ICON_BUTTON =
  "size-9 rounded-[9px] p-0 text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted [&_svg:not([class*='size-'])]:size-[19px]"

/**
 * The drawing tool bar (UI_SPEC §4.6, the `DrawInPlace` mockup): 48px tall, with seven tools,
 * the six inks, Full screen (F) and Done. It stands in for Excalidraw's own UI.
 */
export function DrawingToolbar({
  tool,
  ink,
  fullScreen,
  onTool,
  onInk,
  onFullScreen,
  onDone,
}: DrawingToolbarProps) {
  return (
    <div
      data-testid="drawing-toolbar"
      role="toolbar"
      aria-label="Drawing tools"
      onMouseDown={keepFocus}
      className="flex h-12 items-center gap-0.5 rounded-[14px] border border-border bg-popover px-1.5 shadow-(--shadow-toolbar)"
    >
      {DRAWING_TOOLS.map((def) => {
        const Icon = ICONS[def.id]
        const active = tool === def.id
        return (
          <HintTooltip key={def.id} label={def.label} shortcut={def.key} side="bottom">
            <Button
              data-testid={`drawing-tool-${def.id}`}
              variant="ghost"
              aria-label={def.label}
              aria-pressed={active}
              data-active={active || undefined}
              onClick={() => onTool(def)}
              className={cn(
                ICON_BUTTON,
                'data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary data-active:hover:text-primary-foreground dark:data-active:hover:bg-primary',
              )}
            >
              <Icon stroke={1.75} />
            </Button>
          </HintTooltip>
        )
      })}
      <div aria-hidden className="mx-1.5 h-6 w-px bg-border" />
      {DRAWING_INKS.map((def) => {
        const active = ink === def.id
        return (
          <HintTooltip key={def.id} label={`${def.label} ink`} side="bottom">
            <button
              type="button"
              data-testid={`drawing-ink-${def.id}`}
              aria-label={`${def.label} ink`}
              aria-pressed={active}
              onClick={() => onInk(def)}
              className="grid size-[26px] cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={cn(
                  'size-4 rounded-full',
                  def.swatch,
                  active && 'ring-[1.5px] ring-foreground ring-offset-2 ring-offset-popover',
                )}
              />
            </button>
          </HintTooltip>
        )
      })}
      <div aria-hidden className="mx-1.5 h-6 w-px bg-border" />
      <HintTooltip
        label={fullScreen ? 'Exit full screen' : 'Full screen'}
        shortcut="F"
        side="bottom"
      >
        <Button
          data-testid="drawing-fullscreen"
          variant="ghost"
          aria-label={fullScreen ? 'Exit full screen' : 'Full screen'}
          aria-pressed={fullScreen}
          onClick={onFullScreen}
          className={ICON_BUTTON}
        >
          {fullScreen ? (
            <IconArrowsDiagonalMinimize2 stroke={1.75} className="size-[18px]" />
          ) : (
            <IconArrowsDiagonal stroke={1.75} className="size-[18px]" />
          )}
        </Button>
      </HintTooltip>
      <Button
        data-testid="drawing-done"
        onClick={onDone}
        className="ml-1 h-[34px] rounded-[9px] px-3.5 text-[13px] font-semibold"
      >
        Done
      </Button>
    </div>
  )
}
