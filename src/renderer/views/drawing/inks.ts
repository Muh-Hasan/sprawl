/**
 * The drawing tool bar's tools and inks (UI_SPEC §4.6). The scene is drawn without Excalidraw's
 * dark-mode inversion (`drawing.css`), so an ink is stored as the color it shows, and the
 * thumbnail matches what was drawn. The inks are the sticky-note swatch colors plus white: the
 * one place besides notes where Sprawl shows color.
 */

export const DRAWING_TOOLS = [
  { id: 'select', label: 'Select', key: 'V', type: 'selection' },
  { id: 'pen', label: 'Pen', key: 'P', type: 'freedraw' },
  { id: 'rect', label: 'Rectangle', key: 'R', type: 'rectangle' },
  { id: 'ellipse', label: 'Ellipse', key: 'O', type: 'ellipse' },
  { id: 'arrow', label: 'Arrow', key: 'A', type: 'arrow' },
  { id: 'text', label: 'Text', key: 'T', type: 'text' },
  { id: 'eraser', label: 'Eraser', key: 'E', type: 'eraser' },
] as const

export type DrawingTool = (typeof DRAWING_TOOLS)[number]
export type DrawingToolId = DrawingTool['id']
/** Excalidraw's name for a tool. */
export type ExcalidrawToolType = DrawingTool['type']

/** The tool bar's tool for Excalidraw's active tool, or null for one the bar doesn't have. */
export function toolOfType(type: string): DrawingToolId | null {
  return DRAWING_TOOLS.find((t) => t.type === type)?.id ?? null
}

/**
 * `color` is what goes in the scene (Excalidraw needs the value); `swatch` shows it in the tool
 * bar, from the same tokens (`--drawing-ink-white`, `--note-*-swatch`).
 */
export const DRAWING_INKS = [
  { id: 'white', label: 'White', color: '#e4e4e7', swatch: 'bg-drawing-ink-white' },
  { id: 'sand', label: 'Sand', color: '#e9c46a', swatch: 'bg-note-sand-swatch' },
  { id: 'sage', label: 'Sage', color: '#6fcf97', swatch: 'bg-note-sage-swatch' },
  { id: 'sky', label: 'Sky', color: '#6aa8f0', swatch: 'bg-note-sky-swatch' },
  { id: 'lilac', label: 'Lilac', color: '#a991f0', swatch: 'bg-note-lilac-swatch' },
  { id: 'rose', label: 'Rose', color: '#ec7a95', swatch: 'bg-note-rose-swatch' },
] as const

export type DrawingInk = (typeof DRAWING_INKS)[number]
export type DrawingInkId = DrawingInk['id']

/** The ink of a stroke color, or null for a color that isn't one of the six. */
export function inkOfColor(color: string): DrawingInkId | null {
  const c = color.toLowerCase()
  return DRAWING_INKS.find((ink) => ink.color === c)?.id ?? null
}
