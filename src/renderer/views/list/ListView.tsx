import { useEffect } from 'react'
import { TopBar } from '@/components/TopBar'
import { PANEL_INSET } from '@/lib/panelInset'
import { cn } from '@/lib/utils'
import { useDrawingListStore } from '@/stores/drawingListStore'
import { useListStore } from '@/stores/listStore'
import { DrawingList } from './drawings/DrawingList'
import { NoteList } from './NoteList'

/**
 * The List view (PRODUCT §3.3, UI_SPEC §5b and §7): the notes, or with the header's switch, every
 * drawing as a grid of tiles.
 */
export function ListView() {
  const kind = useListStore((s) => s.kind)
  // The drawings' count shows in the switch on either side.
  useEffect(() => void useDrawingListStore.getState().load(), [])
  return (
    <div data-testid="list-view" className="flex h-full flex-col bg-background">
      <TopBar />
      <div className={cn('flex min-h-0 flex-1 flex-col', PANEL_INSET)}>
        {kind === 'notes' ? <NoteList /> : <DrawingList />}
      </div>
    </div>
  )
}
