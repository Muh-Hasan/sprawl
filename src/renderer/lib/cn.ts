import { createCn } from 'cn/config'

/**
 * The one class merger, for Sprawl's components and shadcn's: the bundler aliases the bare
 * `cn` import in `components/ui/` to this file (electron.vite.config.ts, vitest.config.mts).
 *
 * The default config only knows Tailwind's own text sizes, so it reads `text-kbd` or
 * `text-2xs` as a color and drops it next to `text-muted-foreground`. Sprawl's sizes from
 * globals.css are registered here so they only conflict with other sizes.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: ['kbd', '2xs', 'editor', 'card-title', 'title', 'page-title'] }],
    },
  },
})
