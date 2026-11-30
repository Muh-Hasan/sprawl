import { createElement, lazy, type ComponentType } from 'react'

/**
 * A lazily loaded component that can be fetched ahead of time (DESIGN_SYSTEM §6). `Component`
 * renders the real one directly once its code is in: a `React.lazy` component suspends on its
 * first render even when its code is already loaded, and React then holds the fallback for at
 * least 300ms, so a panel would slide in empty and its content pop in after.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any props, as React.lazy takes
export function preloadable<P extends Record<string, any>>(
  load: () => Promise<ComponentType<P>>,
): { preload: () => Promise<unknown>; isLoaded: () => boolean; Component: ComponentType<P> } {
  let loaded: ComponentType<P> | null = null
  let loading: Promise<ComponentType<P>> | null = null
  const preload = (): Promise<ComponentType<P>> => {
    loading ??= load().then((component) => (loaded = component))
    return loading
  }
  const Lazy = lazy(() => preload().then((component) => ({ default: component })))
  function Preloaded(props: P) {
    return createElement((loaded ?? Lazy) as ComponentType<P>, props)
  }
  return { preload, isLoaded: () => loaded !== null, Component: Preloaded }
}
