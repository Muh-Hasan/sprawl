import { useLayoutEffect, useRef } from 'react'
import { Input } from '@/components/ui/input'

/**
 * A vault folder in a read-only mono field (onboarding and the recovery screen). Long paths
 * overflow, so it shows the end (the folder name), not the drive: again once Geist Mono has
 * loaded, since it's wider than the fallback.
 */
export function VaultPath({ id, path, testId }: { id: string; path: string; testId: string }) {
  const ref = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    const toEnd = (): void => {
      const el = ref.current
      if (el) el.scrollLeft = el.scrollWidth
    }
    toEnd()
    void document.fonts.ready.then(toEnd)
  }, [path])

  return (
    <Input
      id={id}
      ref={ref}
      readOnly
      value={path}
      title={path}
      data-testid={testId}
      className="h-[42px] min-w-0 flex-1 rounded-[10px] bg-background px-3 font-mono text-xs"
    />
  )
}
