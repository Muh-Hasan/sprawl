import { createReactBlockSpec } from '@blocknote/react'
import { bookmarkConfig } from '@shared/blocknoteSchema'
import { Bookmark, BookmarkInput } from './Bookmark'

/** The bookmark block (`@shared/blocknoteSchema`): the card once it has a URL, else its field. */
export const bookmarkBlockSpec = createReactBlockSpec(bookmarkConfig, {
  render: ({ block, editor }) =>
    block.props.url ? (
      <Bookmark url={block.props.url} />
    ) : (
      <BookmarkInput
        onUrl={(url) => editor.updateBlock(block, { props: { url } })}
        onCancel={() => {
          editor.removeBlocks([block])
          editor.focus()
        }}
      />
    ),
})
