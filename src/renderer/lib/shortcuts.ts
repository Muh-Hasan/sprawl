/**
 * Keyboard shortcuts match on the physical key (`KeyboardEvent.code`) plus modifiers, not on
 * `key`, so Shift+1 is `Digit1` with Shift even though it types `!` (ARCHITECTURE §6).
 */
export interface Shortcut {
  /** One or more `KeyboardEvent.code` values, e.g. ['Digit1', 'Numpad1']. */
  codes: readonly string[]
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
}

type KeyLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

export function matchesShortcut(e: KeyLike, s: Shortcut): boolean {
  return (
    s.codes.includes(e.code) &&
    e.ctrlKey === Boolean(s.ctrl) &&
    !e.metaKey &&
    e.shiftKey === Boolean(s.shift) &&
    e.altKey === Boolean(s.alt)
  )
}

/** True while the user is typing, so single-key shortcuts must not fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

const digit = (n: number): Shortcut => ({ codes: [`Digit${n}`, `Numpad${n}`], ctrl: true })

/** View navigation (PRODUCT §4). */
export const NAV_SHORTCUTS = {
  canvas: digit(1),
  list: digit(2),
  log: digit(3),
  settings: { codes: ['Comma'], ctrl: true },
} as const satisfies Record<string, Shortcut>

/** Collapses or expands the sidebar (PRODUCT §4). It works in every view. */
export const SIDEBAR_SHORTCUT: Shortcut = { codes: ['Backslash'], ctrl: true }

/**
 * A new drawing in the middle of the canvas view, ready to draw in (PRODUCT §3.5). It works in
 * every view (switching to the canvas), but not while a drawing is open.
 */
export const NEW_DRAWING_SHORTCUT: Shortcut = { codes: ['KeyD'], ctrl: true, shift: true }

/**
 * A new note from any view (PRODUCT §4): at the middle of the canvas, or a list note in List. It
 * works while typing too, but not while a drawing is open or the palette or sheet is.
 */
export const NEW_NOTE_SHORTCUT: Shortcut = { codes: ['KeyN'], ctrl: true }

/** The command palette (PRODUCT §3.6). It works everywhere, even in the note editor. */
export const PALETTE_SHORTCUT: Shortcut = { codes: ['KeyK'], ctrl: true }

/** App text size (PRODUCT §4): the canvas zoom keys with Shift. They work in every view. */
export const TEXT_SIZE_SHORTCUTS = {
  bigger: { codes: ['Equal', 'NumpadAdd'], ctrl: true, shift: true },
  smaller: { codes: ['Minus', 'NumpadSubtract'], ctrl: true, shift: true },
  reset: { codes: ['Digit0', 'Numpad0'], ctrl: true, shift: true },
} as const satisfies Record<string, Shortcut>

/** The shortcuts sheet (UI_SPEC §12): `?`, which is Shift+/. It only fires when nothing is typed. */
export const SHEET_SHORTCUT: Shortcut = { codes: ['Slash'], shift: true }

/** The keys one by one, e.g. ['Ctrl', 'Shift', '='], for a row of `kbd`s. */
export function shortcutKeys(s: Shortcut): string[] {
  const code = s.codes[0] ?? ''
  // `?` is a key of its own to a reader, not Shift+/.
  if (code === 'Slash' && s.shift && !s.ctrl && !s.alt) return ['?']
  const name = CODE_LABELS[code] ?? code.replace(/^(Digit|Numpad|Key)/, '')
  return [s.ctrl && 'Ctrl', s.shift && 'Shift', s.alt && 'Alt', name].filter(
    (k): k is string => typeof k === 'string',
  )
}

/** The label passed to tooltips, e.g. "Ctrl+1". */
export function shortcutLabel(s: Shortcut): string {
  return shortcutKeys(s).join('+')
}

/** A shortcut as menus, rows and tooltips show it: its keys with spaces, e.g. "Ctrl Enter". */
export function shortcutHint(s: Shortcut): string {
  return shortcutKeys(s).join(' ')
}

/** "Ctrl+Shift+=" → "Ctrl Shift =", for a shortcut that's already a label. */
export function labelToHint(label: string): string {
  return label.split(/\+(?=.)/).join(' ')
}

/** BlockNote's "Ctrl-Alt-c" → "Ctrl Alt C", as Sprawl shows keys. */
export function blockNoteKeysToHint(keys: string): string {
  return keys
    .split(/-(?=.)/)
    .map((k) => (k.length === 1 ? k.toUpperCase() : k))
    .join(' ')
}

const CODE_LABELS: Record<string, string> = {
  Equal: '=',
  Minus: '-',
  Comma: ',',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Delete: 'Del',
  Slash: '/',
}

const key = (code: string): Shortcut => ({ codes: [code] })

/** Note panel shortcuts (PRODUCT §4). */
export const PANEL_SHORTCUTS = {
  fullPage: { codes: ['Enter', 'NumpadEnter'], ctrl: true, shift: true },
  markDone: { codes: ['Enter', 'NumpadEnter'], ctrl: true },
  close: key('Escape'),
} as const satisfies Record<string, Shortcut>

/** Daily log shortcuts (PRODUCT §4): the same keys as restacking on the canvas. */
export const LOG_SHORTCUTS = {
  prevDay: { codes: ['BracketLeft'], ctrl: true },
  nextDay: { codes: ['BracketRight'], ctrl: true },
} as const satisfies Record<string, Shortcut>

/** Canvas shortcuts (PRODUCT §4). Single-key tools only fire when nothing is being typed. */
export const CANVAS_SHORTCUTS = {
  toolSelect: key('KeyV'),
  toolHand: key('KeyH'),
  toolNote: key('KeyN'),
  toolDrawing: key('KeyD'),
  toolImage: key('KeyI'),
  toolLink: key('KeyL'),
  undo: { codes: ['KeyZ'], ctrl: true },
  redo: { codes: ['KeyZ'], ctrl: true, shift: true },
  selectAll: { codes: ['KeyA'], ctrl: true },
  duplicate: { codes: ['KeyD'], ctrl: true },
  bringToFront: { codes: ['BracketRight'], ctrl: true },
  sendToBack: { codes: ['BracketLeft'], ctrl: true },
  delete: { codes: ['Delete', 'Backspace'] },
  open: { codes: ['Enter', 'NumpadEnter'] },
  markDone: { codes: ['Enter', 'NumpadEnter'], ctrl: true },
  clear: key('Escape'),
  zoomIn: { codes: ['Equal', 'NumpadAdd'], ctrl: true },
  zoomOut: { codes: ['Minus', 'NumpadSubtract'], ctrl: true },
  zoomReset: { codes: ['Digit0', 'Numpad0'], ctrl: true },
  zoomFit: { codes: ['Digit1'], shift: true },
} as const satisfies Record<string, Shortcut>
