import { useEffect, type RefObject } from 'react'
import { useCanvasStore } from '@/stores/canvasStore'
import { addFilesToCanvas, transferFiles } from './addFiles'
import { screenToWorld } from './Viewport'

/**
 * Files dragged in from Explorer (PRODUCT §3.1): dropped anywhere on the canvas, over a card or
 * a card being written in too, they land where they were dropped. Images become image cards,
 * other files notes with a file block. Listening in the capture phase keeps a card's editor
 * from taking the drop.
 */
export function useFileDrop(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const carriesFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false

    const onDragOver = (e: DragEvent): void => {
      if (!carriesFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent): void => {
      const files = transferFiles(e.dataTransfer)
      if (files.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      const r = el.getBoundingClientRect()
      const at = screenToWorld(useCanvasStore.getState().viewport, {
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      })
      void addFilesToCanvas(files, at)
    }

    el.addEventListener('dragover', onDragOver, true)
    el.addEventListener('drop', onDrop, true)
    return () => {
      el.removeEventListener('dragover', onDragOver, true)
      el.removeEventListener('drop', onDrop, true)
    }
  }, [ref])
}
