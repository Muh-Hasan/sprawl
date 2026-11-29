import { create } from 'zustand'

/** The image card shown full window (UI_SPEC §4.7), or null. */
interface LightboxState {
  itemId: string | null
  open(itemId: string): void
  close(): void
}

export const useLightbox = create<LightboxState>()((set) => ({
  itemId: null,
  open: (itemId) => set({ itemId }),
  close: () => set({ itemId: null }),
}))
