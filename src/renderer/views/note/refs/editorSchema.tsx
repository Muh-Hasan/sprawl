import { BlockNoteSchema, defaultInlineContentSpecs } from '@blocknote/core'
import { createReactInlineContentSpec } from '@blocknote/react'
import { noteBlockSpecs, noteStyleSpecs, refConfig } from '@shared/blocknoteSchema'
import { bookmarkBlockSpec } from '../bookmark/BookmarkBlock'
import { RefPill } from './RefPill'

/** The `ref` inline content as the editor shows it: a pill with its target's title. */
const refPillSpec = createReactInlineContentSpec(refConfig, {
  render: ({ inlineContent }) => <RefPill target={inlineContent.props} />,
})

/**
 * The shared note schema (`@shared/blocknoteSchema`), with `[[links]]` drawn as pills and the
 * bookmark block.
 */
export const editorSchema = BlockNoteSchema.create({
  blockSpecs: { ...noteBlockSpecs, bookmark: bookmarkBlockSpec() },
  inlineContentSpecs: { ...defaultInlineContentSpecs, ref: refPillSpec },
  styleSpecs: noteStyleSpecs,
})

export type EditorSchema = typeof editorSchema
