import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import type { WindowAction } from '@shared/api'
import { cn } from '@/lib/utils'

/**
 * Minimize, maximize and close at the window's top right. The window has no native frame
 * (Electrobun has no title bar overlay), so these take the place of Windows' caption buttons,
 * in the `pr-caption` space every top bar already leaves free.
 */
export function CaptionButtons() {
  const [maximized, setMaximized] = useState(false)
  useEffect(
    () => window.sprawl.on('window:maximized', ({ maximized }) => setMaximized(maximized)),
    [],
  )
  const act = (action: WindowAction) => () => void window.sprawl.app.windowControl(action)
  const button = cn(
    'flex h-full w-1/3 items-center justify-center text-muted-foreground transition-colors',
    '[-webkit-app-region:no-drag] hover:bg-muted hover:text-foreground',
  )
  return (
    <div
      data-testid="caption-buttons"
      className="fixed top-0 right-0 z-50 flex h-11 w-caption [-webkit-app-region:no-drag]"
    >
      <button type="button" aria-label="Minimize" data-testid="caption-minimize" className={button} onClick={act('minimize')}>
        <Minus className="size-4" strokeWidth={1.5} />
      </button>
      <button
        type="button"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        data-testid="caption-maximize"
        className={button}
        onClick={act('toggle-maximize')}
      >
        {maximized ? <Copy className="size-3.5 -scale-x-100" strokeWidth={1.5} /> : <Square className="size-3.5" strokeWidth={1.5} />}
      </button>
      <button
        type="button"
        aria-label="Close"
        data-testid="caption-close"
        className={cn(button, 'hover:bg-destructive hover:text-white')}
        onClick={act('close')}
      >
        <X className="size-4" strokeWidth={1.5} />
      </button>
    </div>
  )
}
