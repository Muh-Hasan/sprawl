import { useEffect } from 'react'
import { create } from 'zustand'
import type { RefInfo, RefTarget } from '@shared/types'
import { useCanvasStore } from './canvasStore'
import { useDrawingListStore } from './drawingListStore'
import { useListStore } from './listStore'
import { useNoteStore } from './noteStore'

/** After a change elsewhere settles, the pills on screen look their targets up again. */
const REFRESH_MS = 400

interface RefState {
  /** What each `[[link]]` target shows, by `refKey`; missing until its first lookup. */
  infos: Record<string, RefInfo>
}

/**
 * The titles `[[link]]` pills show (ARCHITECTURE §6, refs API). Pills keep the target only, so
 * each one on screen asks for its title here: lookups are batched into one `refs.lookup`, and
 * the targets on screen are looked up again when something could have renamed or deleted one
 * (the canvas, the List or the open note changed, main's `data:changed`, the window came back).
 */
export const useRefStore = create<RefState>()(() => ({ infos: {} }))

export function refKey(t: RefTarget): string {
  return `${t.kind}:${t.id}`
}

/** How many pills show each target. */
const watched = new Map<string, { target: RefTarget; count: number }>()
const queued = new Map<string, RefTarget>()
let flushQueued = false
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let listening = false

function queue(targets: Iterable<RefTarget>): void {
  for (const t of targets) queued.set(refKey(t), t)
  if (flushQueued || queued.size === 0) return
  flushQueued = true
  queueMicrotask(() => {
    flushQueued = false
    const targets = [...queued.values()]
    queued.clear()
    void lookup(targets)
  })
}

async function lookup(targets: RefTarget[]): Promise<void> {
  if (targets.length === 0) return
  let infos: RefInfo[]
  try {
    infos = await window.sprawl.refs.lookup(targets)
  } catch (err) {
    console.error('[refs] lookup failed', err)
    return
  }
  useRefStore.setState((s) => {
    const next = { ...s.infos }
    for (const info of infos) next[refKey(info)] = info
    return { infos: next }
  })
}

/** Looks up every target on screen again, soon (changes come in bursts). */
export function refreshRefs(): void {
  if (watched.size === 0) return
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => queue([...watched.values()].map((w) => w.target)), REFRESH_MS)
}

/** The changes that can rename or delete a target, heard once the first pill shows. */
function listen(): void {
  if (listening) return
  listening = true
  useCanvasStore.subscribe((s, prev) => {
    if (s.items !== prev.items) refreshRefs()
  })
  useListStore.subscribe(refreshRefs)
  useDrawingListStore.subscribe(refreshRefs)
  useNoteStore.subscribe((s, prev) => {
    if (s.note?.title !== prev.note?.title || s.note?.deletedAt !== prev.note?.deletedAt)
      refreshRefs()
  })
  window.addEventListener('focus', refreshRefs)
}

/** Counts a pill showing `target` and looks it up; returns the uncount. */
export function watchRef(target: RefTarget): () => void {
  listen()
  const key = refKey(target)
  const entry = watched.get(key)
  if (entry) entry.count++
  else watched.set(key, { target, count: 1 })
  // Shown from the cache at once, and looked up again in case it changed meanwhile.
  queue([target])
  return () => {
    const w = watched.get(key)
    if (w && --w.count === 0) watched.delete(key)
  }
}

/** A pill's target as it reads now; undefined until the first lookup lands. */
export function useRefInfo(target: RefTarget): RefInfo | undefined {
  const { kind, id } = target
  useEffect(() => watchRef({ kind, id }), [kind, id])
  return useRefStore((s) => s.infos[`${kind}:${id}`])
}

/** Puts a target picked in the `[[` menu in the cache, so its pill shows the title at once. */
export function primeRef(info: RefInfo): void {
  useRefStore.setState((s) => ({ infos: { ...s.infos, [refKey(info)]: info } }))
}
