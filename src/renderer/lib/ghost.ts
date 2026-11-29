/**
 * Plays an exit for something that's already gone from the stores (DESIGN_SYSTEM §6): a still
 * copy of `node` goes into `parent`, inert, without ids or test ids, at the same scroll, with
 * `data-ghost` set to `kind` so the CSS gives it its exit animation. It's removed once that ends,
 * or after `maxMs` at the latest.
 *
 * Call it from a ref's cleanup. The copy is taken there, while the node is whole, but only put
 * in if the node has really left the page by the next microtask: StrictMode (in development)
 * runs every ref's cleanup once on mount too, with the node staying where it is.
 */
export function leaveGhost(
  node: HTMLElement,
  parent: HTMLElement | null,
  kind: string,
  maxMs = 600,
): void {
  if (!parent?.isConnected) return
  const ghost = node.cloneNode(true) as HTMLElement
  const scrolled = [...node.querySelectorAll<HTMLElement>('*')].map((el) => el.scrollTop)
  queueMicrotask(() => {
    if (node.isConnected || !parent.isConnected) return
    for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>('*')]) {
      for (const attr of [...el.attributes])
        if (
          attr.name === 'id' ||
          attr.name === 'data-testid' ||
          /^data-(card|note)-/.test(attr.name)
        )
          el.removeAttribute(attr.name)
    }
    ghost.inert = true
    ghost.setAttribute('aria-hidden', 'true')
    ghost.dataset.ghost = kind
    parent.appendChild(ghost)
    ghost.querySelectorAll<HTMLElement>('*').forEach((el, i) => {
      if (scrolled[i]) el.scrollTop = scrolled[i]
    })
    const remove = (): void => ghost.remove()
    ghost.addEventListener('animationend', (e) => e.target === ghost && remove())
    setTimeout(remove, maxMs)
  })
}
