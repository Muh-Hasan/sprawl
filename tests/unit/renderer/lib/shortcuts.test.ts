import { describe, expect, it } from 'vitest'
import {
  blockNoteKeysToHint,
  CANVAS_SHORTCUTS,
  matchesShortcut,
  NAV_SHORTCUTS,
  NEW_DRAWING_SHORTCUT,
  NEW_NOTE_SHORTCUT,
  labelToHint,
  PALETTE_SHORTCUT,
  SHEET_SHORTCUT,
  shortcutHint,
  shortcutKeys,
  shortcutLabel,
  SIDEBAR_SHORTCUT,
  TEXT_SIZE_SHORTCUTS,
  type Shortcut,
} from '../../../../src/renderer/lib/shortcuts'
import { shortcutGroups } from '../../../../src/renderer/views/help/shortcutGroups'

const key = (
  code: string,
  mods: Partial<Record<'ctrl' | 'shift' | 'alt' | 'meta', boolean>> = {},
) => ({
  code,
  ctrlKey: mods.ctrl ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
  metaKey: mods.meta ?? false,
})

describe('matchesShortcut', () => {
  it('matches the physical key with exactly the given modifiers', () => {
    expect(matchesShortcut(key('Digit1', { ctrl: true }), NAV_SHORTCUTS.canvas)).toBe(true)
    expect(matchesShortcut(key('Numpad3', { ctrl: true }), NAV_SHORTCUTS.log)).toBe(true)
    expect(matchesShortcut(key('Backslash', { ctrl: true }), SIDEBAR_SHORTCUT)).toBe(true)
  })

  it('rejects missing or extra modifiers and other keys', () => {
    expect(matchesShortcut(key('Digit1'), NAV_SHORTCUTS.canvas)).toBe(false)
    expect(matchesShortcut(key('Digit1', { ctrl: true, shift: true }), NAV_SHORTCUTS.canvas)).toBe(
      false,
    )
    expect(matchesShortcut(key('Digit1', { ctrl: true, alt: true }), NAV_SHORTCUTS.canvas)).toBe(
      false,
    )
    expect(matchesShortcut(key('Digit1', { ctrl: true, meta: true }), NAV_SHORTCUTS.canvas)).toBe(
      false,
    )
    expect(matchesShortcut(key('Digit2', { ctrl: true }), NAV_SHORTCUTS.canvas)).toBe(false)
  })

  it('matches Shift+1 by code even though it types "!"', () => {
    expect(
      matchesShortcut(key('Digit1', { shift: true }), { codes: ['Digit1'], shift: true }),
    ).toBe(true)
  })
})

describe('shortcutLabel', () => {
  it('formats tooltips as Ctrl+1', () => {
    expect(shortcutLabel(NAV_SHORTCUTS.log)).toBe('Ctrl+3')
    expect(shortcutLabel({ codes: ['KeyD'], ctrl: true, shift: true })).toBe('Ctrl+Shift+D')
    expect(shortcutLabel(PALETTE_SHORTCUT)).toBe('Ctrl+K')
    expect(shortcutLabel(NAV_SHORTCUTS.settings)).toBe('Ctrl+,')
    expect(shortcutLabel(SIDEBAR_SHORTCUT)).toBe('Ctrl+\\')
  })
})

describe('shortcutKeys', () => {
  it('lists the keys one by one, for a row of kbds', () => {
    expect(shortcutKeys(TEXT_SIZE_SHORTCUTS.bigger)).toEqual(['Ctrl', 'Shift', '='])
    expect(shortcutKeys(CANVAS_SHORTCUTS.zoomFit)).toEqual(['Shift', '1'])
    expect(shortcutKeys(CANVAS_SHORTCUTS.toolHand)).toEqual(['H'])
  })
})

describe('canvas shortcuts', () => {
  it('zooms with Ctrl+= / Ctrl+- / Ctrl+0, numpad keys included', () => {
    expect(matchesShortcut(key('Equal', { ctrl: true }), CANVAS_SHORTCUTS.zoomIn)).toBe(true)
    expect(matchesShortcut(key('NumpadAdd', { ctrl: true }), CANVAS_SHORTCUTS.zoomIn)).toBe(true)
    expect(matchesShortcut(key('Minus', { ctrl: true }), CANVAS_SHORTCUTS.zoomOut)).toBe(true)
    expect(matchesShortcut(key('NumpadSubtract', { ctrl: true }), CANVAS_SHORTCUTS.zoomOut)).toBe(
      true,
    )
    expect(matchesShortcut(key('Digit0', { ctrl: true }), CANVAS_SHORTCUTS.zoomReset)).toBe(true)
    expect(matchesShortcut(key('Equal'), CANVAS_SHORTCUTS.zoomIn)).toBe(false)
  })

  it('fits with Shift+1 and picks tools with bare V and H', () => {
    expect(matchesShortcut(key('Digit1', { shift: true }), CANVAS_SHORTCUTS.zoomFit)).toBe(true)
    expect(matchesShortcut(key('KeyV'), CANVAS_SHORTCUTS.toolSelect)).toBe(true)
    expect(matchesShortcut(key('KeyH'), CANVAS_SHORTCUTS.toolHand)).toBe(true)
    expect(matchesShortcut(key('KeyV', { ctrl: true }), CANVAS_SHORTCUTS.toolSelect)).toBe(false)
  })

  it('labels them for tooltips', () => {
    expect(shortcutLabel(CANVAS_SHORTCUTS.zoomIn)).toBe('Ctrl+=')
    expect(shortcutLabel(CANVAS_SHORTCUTS.zoomOut)).toBe('Ctrl+-')
    expect(shortcutLabel(CANVAS_SHORTCUTS.zoomReset)).toBe('Ctrl+0')
    expect(shortcutLabel(CANVAS_SHORTCUTS.toolHand)).toBe('H')
  })
})

describe('app-wide shortcuts', () => {
  const appWide = [
    ...Object.values(NAV_SHORTCUTS),
    ...Object.values(TEXT_SIZE_SHORTCUTS),
    SIDEBAR_SHORTCUT,
    NEW_NOTE_SHORTCUT,
    NEW_DRAWING_SHORTCUT,
    PALETTE_SHORTCUT,
    SHEET_SHORTCUT,
  ]
  const same = (a: Shortcut, b: Shortcut) =>
    a.codes.some((c) => b.codes.includes(c)) &&
    Boolean(a.ctrl) === Boolean(b.ctrl) &&
    Boolean(a.shift) === Boolean(b.shift) &&
    Boolean(a.alt) === Boolean(b.alt)

  it('make a new note with Ctrl+N', () => {
    expect(matchesShortcut(key('KeyN', { ctrl: true }), NEW_NOTE_SHORTCUT)).toBe(true)
    expect(matchesShortcut(key('KeyN'), NEW_NOTE_SHORTCUT)).toBe(false)
    expect(shortcutLabel(NEW_NOTE_SHORTCUT)).toBe('Ctrl+N')
  })

  it('never share keys with the canvas, so one press never does two things', () => {
    for (const s of appWide)
      for (const c of Object.values(CANVAS_SHORTCUTS))
        expect(same(s, c), shortcutLabel(s)).toBe(false)
  })
})

describe('text size shortcuts', () => {
  it('are the canvas zoom keys with Shift, and never clash with them', () => {
    const bigger = key('Equal', { ctrl: true, shift: true })
    expect(matchesShortcut(bigger, TEXT_SIZE_SHORTCUTS.bigger)).toBe(true)
    expect(matchesShortcut(bigger, CANVAS_SHORTCUTS.zoomIn)).toBe(false)
    expect(
      matchesShortcut(key('Minus', { ctrl: true, shift: true }), TEXT_SIZE_SHORTCUTS.smaller),
    ).toBe(true)
    expect(
      matchesShortcut(key('Digit0', { ctrl: true, shift: true }), TEXT_SIZE_SHORTCUTS.reset),
    ).toBe(true)
    expect(matchesShortcut(key('Equal', { ctrl: true }), TEXT_SIZE_SHORTCUTS.bigger)).toBe(false)
  })

  it('labels them for tooltips', () => {
    expect(shortcutLabel(TEXT_SIZE_SHORTCUTS.bigger)).toBe('Ctrl+Shift+=')
    expect(shortcutLabel(TEXT_SIZE_SHORTCUTS.reset)).toBe('Ctrl+Shift+0')
  })
})

describe('hints', () => {
  it('spaces the keys out, as menus, rows and tooltips show them', () => {
    expect(shortcutHint(CANVAS_SHORTCUTS.markDone)).toBe('Ctrl Enter')
    expect(shortcutHint(CANVAS_SHORTCUTS.delete)).toBe('Del')
    expect(labelToHint('Ctrl+Shift+=')).toBe('Ctrl Shift =')
    expect(labelToHint('Ctrl++')).toBe('Ctrl +')
    expect(labelToHint('Enter')).toBe('Enter')
  })

  it("turns BlockNote's slash-menu keys into Sprawl's", () => {
    expect(blockNoteKeysToHint('Ctrl-Alt-1')).toBe('Ctrl Alt 1')
    expect(blockNoteKeysToHint('Ctrl-Alt-c')).toBe('Ctrl Alt C')
    expect(blockNoteKeysToHint('Ctrl-Shift-8')).toBe('Ctrl Shift 8')
    expect(blockNoteKeysToHint('Ctrl--')).toBe('Ctrl -')
  })
})

describe('the shortcuts sheet', () => {
  it('opens on ? (Shift+/) and shows it as one key', () => {
    expect(matchesShortcut(key('Slash', { shift: true }), SHEET_SHORTCUT)).toBe(true)
    expect(matchesShortcut(key('Slash'), SHEET_SHORTCUT)).toBe(false)
    expect(shortcutKeys(SHEET_SHORTCUT)).toEqual(['?'])
  })

  it('lists three groups with unique rows, and quick capture as it is set', () => {
    const groups = shortcutGroups('Ctrl+Alt+K')
    expect(groups.map((g) => g.title)).toEqual(['Everywhere', 'Canvas', 'Notes and log'])
    const ids = groups.flatMap((g) => g.rows.map((r) => r.id))
    expect(new Set(ids).size).toBe(ids.length)
    const capture = groups[0]!.rows.find((r) => r.id === 'capture')
    expect(capture?.keys).toEqual(['Ctrl', 'Alt', 'K'])
    expect(shortcutGroups(null)[0]!.rows.find((r) => r.id === 'capture')?.keys).toEqual([])
  })
})
