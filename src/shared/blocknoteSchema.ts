import { createHeadingBlockSpec, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core'
import { REF_KINDS } from './types'

/**
 * The parts of the note body schema (PRODUCT §3.2, ARCHITECTURE §6), which the editor builds into
 * its schema (`views/note/refs/editorSchema.tsx`): paragraph, one heading level, bullet, numbered
 * and check lists, quote, code block, divider, image and file, plus the `ref` inline content for
 * `[[links]]` and the `bookmark` block (`bookmarkConfig`, a web link shown with its preview). No tables, toggles, audio or video. Main doesn't load the schema: it reads the saved
 * block JSON by hand (`db/derive.ts`, `services/export/markdown.ts`).
 *
 * Styles are the text ones only (bold, italic, underline, strike, code): the app is
 * monochrome, so BlockNote's text and background colors are left out (DESIGN_SYSTEM §2).
 */

export const noteBlockSpecs = {
  paragraph: defaultBlockSpecs.paragraph,
  // One heading level, styled smaller than the note's title (the title is the main heading).
  heading: createHeadingBlockSpec({ levels: [1], allowToggleHeadings: false }),
  bulletListItem: defaultBlockSpecs.bulletListItem,
  numberedListItem: defaultBlockSpecs.numberedListItem,
  checkListItem: defaultBlockSpecs.checkListItem,
  quote: defaultBlockSpecs.quote,
  codeBlock: defaultBlockSpecs.codeBlock,
  divider: defaultBlockSpecs.divider,
  image: defaultBlockSpecs.image,
  file: defaultBlockSpecs.file,
}

export const noteStyleSpecs = {
  bold: defaultStyleSpecs.bold,
  italic: defaultStyleSpecs.italic,
  underline: defaultStyleSpecs.underline,
  strike: defaultStyleSpecs.strike,
  code: defaultStyleSpecs.code,
}

/**
 * An internal `[[link]]` to a note or a drawing (ARCHITECTURE §4): it holds the target only, and
 * its title is looked up when it shows, so a rename shows everywhere. Main reads it in
 * `db/derive.ts` (`refs`, and the title in `body_text`).
 */
export const refConfig = {
  type: 'ref',
  propSchema: {
    kind: { default: 'note', values: REF_KINDS },
    id: { default: '' },
  },
  content: 'none',
} as const

/**
 * A bookmark: a web page shown as a card with its preview (title, description, image and icon),
 * made by pasting a URL and picking Bookmark, or from the `/` menu. It holds the URL only; the
 * preview is fetched as it shows. Main reads it in `db/derive.ts` (the URL in `body_text`) and
 * exports it as a link.
 */
export const bookmarkConfig = {
  type: 'bookmark',
  propSchema: { url: { default: '' } },
  content: 'none',
} as const
