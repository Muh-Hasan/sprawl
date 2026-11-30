import {
  BlockNoteSchema,
  createHeadingBlockSpec,
  createInlineContentSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core'
import { REF_KINDS } from './types'

/**
 * The note body schema (PRODUCT §3.2, ARCHITECTURE §6), shared by the editor and (phase 11)
 * the markdown export: paragraph, one heading level, bullet, numbered and check lists, quote, code
 * block, divider, image and file, plus the `ref` inline content for `[[links]]`. No tables,
 * toggles, audio or video.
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
 * The `ref` without React, for main (the export) and anything else outside the editor: a span
 * carrying its target. The editor swaps in a pill that shows the title (`views/note/refs`).
 */
export const refSpec = createInlineContentSpec(refConfig, {
  render: () => {
    // This file is also built for main, which has no DOM types; it only renders where there's a
    // document (the editor, or server-util's).
    const doc = (globalThis as unknown as { document: { createElement(tag: 'span'): object } })
      .document
    return { dom: doc.createElement('span') as never }
  },
})

export const noteSchema = BlockNoteSchema.create({
  blockSpecs: noteBlockSpecs,
  inlineContentSpecs: { ...defaultInlineContentSpecs, ref: refSpec },
  styleSpecs: noteStyleSpecs,
})

export type NoteSchema = typeof noteSchema
