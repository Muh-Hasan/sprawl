/**
 * Cards made in this session that haven't been drawn yet, so they pop in (DESIGN_SYSTEM §6)
 * while cards that load or scroll back into view just appear. Undoing a delete makes its cards
 * fresh again, so they pop back.
 */
const fresh = new Set<string>()

/** Cards just deleted: as each one unmounts, a still copy of it plays the exit. */
const removed = new Set<string>()

export function markFresh(id: string): void {
  removed.delete(id)
  fresh.add(id)
}

/** True the first time a fresh card asks. */
export function takeFresh(id: string): boolean {
  return fresh.delete(id)
}

export function markRemoved(id: string): void {
  fresh.delete(id)
  removed.add(id)
}

/** True the first time a deleted card asks (as it unmounts). */
export function takeRemoved(id: string): boolean {
  return removed.delete(id)
}
