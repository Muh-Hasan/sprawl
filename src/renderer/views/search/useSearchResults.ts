import { useEffect, useState } from 'react'
import type { SearchResult } from '@shared/types'
import { RECENT_NOTES, recentNoteHit } from './paletteQuery'

/**
 * What the palette finds for `term` (PRODUCT §3.6): notes, drawings and log entries holding every
 * word, grouped in that order, with the matched words marked. With no term, the few open notes
 * edited last. None while `enabled` is off (commands only). Late answers for an older term are
 * dropped, and the last results stay up until the new ones arrive, so the list doesn't flicker.
 */
export function useSearchResults(term: string, enabled: boolean): SearchResult[] {
  const [results, setResults] = useState<SearchResult[]>([])
  useEffect(() => {
    if (!enabled) return
    let live = true
    const found: Promise<SearchResult[]> = term
      ? window.sprawl.search.query(term)
      : window.sprawl.notes
          .list({ tab: 'open', colors: [], text: '', sort: 'edited' })
          .then((rows) => rows.slice(0, RECENT_NOTES).map(recentNoteHit))
    found.then(
      (all) => live && setResults(all),
      () => live && setResults([]),
    )
    return () => {
      live = false
    }
  }, [term, enabled])
  return enabled ? results : []
}
