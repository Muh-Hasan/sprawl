import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { SPRING } from '@/lib/motion'
import { useMotionStore } from '@/stores/motionStore'

/**
 * Motion for everything under it. With Reduce motion on (the setting or Windows), Motion's
 * slides, scales and layout glides are dropped and only opacity still animates, matching the
 * CSS rules keyed off `data-reduce-motion`.
 */
export function AppMotion({ children }: { children: ReactNode }) {
  const reduce = useMotionStore((s) => s.setting || s.system)
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'never'} transition={SPRING.smooth}>
      {children}
    </MotionConfig>
  )
}
