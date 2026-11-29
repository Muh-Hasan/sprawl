import { preloadable } from '@/lib/preloadable'

/** The note editor (BlockNote), loaded the first time a note opens or once the app is idle. */
export const EditorLoader = preloadable(() => import('./Editor').then((m) => m.default))

export const preloadEditor = EditorLoader.preload
