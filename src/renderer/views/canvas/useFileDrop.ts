import { useEffect, type RefObject } from 'react'
import { pastedUrl } from '@/lib/urls'
import { useCanvasStore } from '@/stores/canvasStore'
import { addFilesToCanvas, transferFiles } from './addFiles'
import { createLinkAt } from './links'
import { screenToWorld } from './Viewport'

/** The link in a drop from a browser (`text/uri-list`: one URL per line, `#` lines are comments). */
export function droppedUrl(data: DataTransfer | null): string | null {
  const lines = (data?.getData('text/uri-list') ?? '').split(/\r?\n/)
  const first = lines.find((line) => line.trim() !== '' && !line.startsWith('#'))
  return first ? pastedUrl(first) : null
}

/**
 * Files dragged in from Explorer (PRODUCT §3.1): dropped anywhere on the canvas, over a card or
 * a card being written in too, they land where they were dropped. Images become image cards,
 * other files notes with a file block. A link dragged from a browser becomes a link card.
 * Listening in the capture phase keeps a card's editor from taking the drop.
 */
export function useFileDrop(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const carries = (e: DragEvent): boolean => {
      const types = e.dataTransfer?.types ?? []
      return types.includes('Files') || types.includes('text/uri-list')
    }

    const onDragOver = (e: DragEvent): void => {
      if (!carries(e)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent): void => {
      const files = transferFiles(e.dataTransfer)
      const url = files.length === 0 ? droppedUrl(e.dataTransfer) : null
      if (files.length === 0 && !url) return
      e.preventDefault()
      e.stopPropagation()
      const r = el.getBoundingClientRect()
      const at = screenToWorld(useCanvasStore.getState().viewport, {
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      })
      if (url) createLinkAt(url, at)
      else void addFilesToCanvas(files, at)
    }

    el.addEventListener('dragover', onDragOver, true)
    el.addEventListener('drop', onDrop, true)
    return () => {
      el.removeEventListener('dragover', onDragOver, true)
      el.removeEventListener('drop', onDrop, true)
    }
  }, [ref])
}
