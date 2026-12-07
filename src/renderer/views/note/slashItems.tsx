import type {
  BlockNoteEditor,
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from '@blocknote/core'
import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core'
import { en } from '@blocknote/core/locales'
import { getDefaultReactSlashMenuItems, type DefaultReactSuggestionItem } from '@blocknote/react'
import {
  IconBookmark,
  IconCode,
  IconHeading,
  IconList,
  IconListCheck,
  IconListNumbers,
  IconMinus,
  IconPaperclip,
  IconPhoto,
  IconPilcrow,
  IconQuote,
  type Icon,
} from '@tabler/icons-react'
import { blockNoteKeysToHint } from '@/lib/shortcuts'
import type { EditorSchema } from './refs/editorSchema'

/**
 * The `/` menu (PRODUCT §3.2, UI_SPEC §5.1): BlockNote's slash items, cut to Sprawl's blocks
 * and shown the way Sprawl's other menus are, in sentence case with Tabler icons and keys
 * spaced out in Geist Mono ("Ctrl Alt 1"). `SlashMenu` draws them; BlockNote still filters
 * them and runs the keyboard.
 */

export type SlashItem = DefaultReactSuggestionItem & { key: string }

/** Sprawl's blocks, in menu order, with their icons. Links come from `[[` (`RefPicker`). */
const BLOCKS: Record<string, Icon> = {
  paragraph: IconPilcrow,
  heading: IconHeading,
  bullet_list: IconList,
  numbered_list: IconListNumbers,
  check_list: IconListCheck,
  quote: IconQuote,
  code_block: IconCode,
  divider: IconMinus,
  image: IconPhoto,
  file: IconPaperclip,
}
const ORDER = Object.keys(BLOCKS)

const BLOCKS_GROUP = 'Blocks'
const MEDIA_GROUP = 'Media'

/** The `slash_menu` part of the editor's dictionary: titles, subtexts and groups. */
export const SLASH_MENU_DICTIONARY = {
  ...en.slash_menu,
  paragraph: { ...en.slash_menu.paragraph, subtext: 'Plain text', group: BLOCKS_GROUP },
  heading: {
    ...en.slash_menu.heading,
    title: 'Heading',
    subtext: 'A section heading',
    group: BLOCKS_GROUP,
  },
  bullet_list: {
    ...en.slash_menu.bullet_list,
    title: 'Bullet list',
    subtext: 'A list of points',
    group: BLOCKS_GROUP,
  },
  numbered_list: {
    ...en.slash_menu.numbered_list,
    title: 'Numbered list',
    subtext: 'A list in order',
    group: BLOCKS_GROUP,
  },
  check_list: {
    ...en.slash_menu.check_list,
    title: 'Checklist',
    subtext: 'To-dos to tick off',
    group: BLOCKS_GROUP,
  },
  quote: { ...en.slash_menu.quote, subtext: 'A quote or excerpt', group: BLOCKS_GROUP },
  code_block: {
    ...en.slash_menu.code_block,
    title: 'Code block',
    subtext: 'Code in monospace',
    group: BLOCKS_GROUP,
  },
  divider: { ...en.slash_menu.divider, subtext: 'A line between blocks', group: BLOCKS_GROUP },
  image: { ...en.slash_menu.image, subtext: 'Paste, drop or choose an image', group: MEDIA_GROUP },
  file: { ...en.slash_menu.file, subtext: 'Attach any file', group: MEDIA_GROUP },
}

/** The menu's items for an editor, in Sprawl's order with its icons and key hints. */
export function slashMenuItems<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<B, I, S>): SlashItem[] {
  return (getDefaultReactSlashMenuItems(editor) as SlashItem[])
    .filter((item) => item.key in BLOCKS)
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
    .map((item): SlashItem => {
      const BlockIcon = BLOCKS[item.key]!
      return {
        ...item,
        icon: <BlockIcon aria-hidden stroke={1.75} className="size-4" />,
        badge: item.badge && blockNoteKeysToHint(item.badge),
      }
    })
}

/** Bookmark, last under Media: an empty bookmark asking for its link (`BookmarkBlock`). */
export function bookmarkSlashItem(editor: EditorSchema['BlockNoteEditor']): SlashItem {
  return {
    key: 'bookmark',
    title: 'Bookmark',
    subtext: "A link with the page's preview",
    group: MEDIA_GROUP,
    aliases: ['link', 'url', 'web', 'embed'],
    icon: <IconBookmark aria-hidden stroke={1.75} className="size-4" />,
    onItemClick: () => {
      insertOrUpdateBlockForSlashMenu(editor, { type: 'bookmark' })
    },
  }
}
