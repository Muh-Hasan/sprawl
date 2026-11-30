import init from './0000_init.sql' with { type: 'text' }
import pinnedNotes from './0001_pinned_notes.sql' with { type: 'text' }
import fileUrls from './0002_file_urls.sql' with { type: 'text' }

/**
 * Every migration, in order. drizzle-kit writes the SQL (see drizzle.config.ts); each new file
 * is imported here as text so the bundler inlines it into main and there's no migrations folder to ship.
 * Never edit or reorder a migration once it has been released; add a new one instead.
 */
export const MIGRATIONS: readonly { name: string; sql: string }[] = [
  { name: '0000_init', sql: init },
  { name: '0001_pinned_notes', sql: pinnedNotes },
  { name: '0002_file_urls', sql: fileUrls },
]
