import type { EditorSchema } from '../refs/editorSchema'

export type NoteEditor = EditorSchema['BlockNoteEditor']

/** A URL just pasted into the note, and where the menu opens (below the cursor, in px). */
export interface PastedLink {
  url: string
  x: number
  y: number
}

/** The menu's width (px). */
export const MENU_W = 260

/** Where a pasted link's menu opens: just below the cursor, inside the window. */
export function pastedAt(editor: NoteEditor, url: string): PastedLink | null {
  const view = editor.prosemirrorView
  if (!view) return null
  const at = view.coordsAtPos(view.state.selection.from)
  // Kept inside the window: the cursor is often at the panel's right edge after a long URL.
  const x = Math.max(8, Math.min(at.left, window.innerWidth - MENU_W - 8))
  return { url, x, y: at.bottom + 6 }
}

/**
 * Turns the link just pasted at the cursor into a bookmark block: the URL comes out of the text,
 * and the bookmark goes in its place (the block was the URL alone) or after its block.
 */
export function pasteAsBookmark(editor: NoteEditor, url: string): void {
  const block = editor.getTextCursorPosition().block
  const content = Array.isArray(block.content) ? block.content : []
  let removed = false
  const rest = content.flatMap((node) => {
    if (removed) return [node]
    if (node.type === 'link' && node.href === url) {
      removed = true
      return []
    }
    if (node.type === 'text' && node.text.includes(url)) {
      removed = true
      const text = node.text.replace(url, '')
      return text ? [{ ...node, text }] : []
    }
    return [node]
  })
  const bookmark = { type: 'bookmark' as const, props: { url } }
  const empty = rest.every((n) => n.type === 'text' && n.text.trim() === '')
  if (empty) {
    const [made] = editor.replaceBlocks([block], [bookmark]).insertedBlocks
    if (!made) return
    const next = editor.getNextBlock(made)
    if (next) editor.setTextCursorPosition(next, 'start')
    else {
      const [para] = editor.insertBlocks([{ type: 'paragraph' }], made, 'after')
      if (para) editor.setTextCursorPosition(para, 'start')
    }
  } else {
    editor.updateBlock(block, { content: rest })
    editor.insertBlocks([bookmark], block, 'after')
  }
  editor.focus()
}
