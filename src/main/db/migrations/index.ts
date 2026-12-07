import init from './0000_init.sql?raw'
import pinnedNotes from './0001_pinned_notes.sql?raw'
import searchIndex from './0002_search_index.sql?raw'
import linkPreviews from './0003_link_previews.sql?raw'

/**
 * Every migration, in order. drizzle-kit writes the SQL (see drizzle.config.ts); each new file
 * is imported here so Vite bundles it into main and there's no migrations folder to ship.
 * Never edit or reorder a migration once it has been released; add a new one instead.
 */
export const MIGRATIONS: readonly { name: string; sql: string }[] = [
  { name: '0000_init', sql: init },
  { name: '0001_pinned_notes', sql: pinnedNotes },
  { name: '0002_search_index', sql: searchIndex },
  { name: '0003_link_previews', sql: linkPreviews },
]
