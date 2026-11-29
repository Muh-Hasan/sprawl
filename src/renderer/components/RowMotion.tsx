import { motion, useIsPresent } from 'motion/react'
import type { ReactNode } from 'react'
import { SPRING } from '@/lib/motion'

/**
 * How a row of a list (the List view, the daily log) comes and goes (DESIGN_SYSTEM §6): it rises
 * 6px into place as it joins (after `delay` seconds, which staggers rows that open together),
 * slides when the rows around it change, and fades as it leaves while the rest close up over
 * it. Use inside `<AnimatePresence mode="popLayout">`. A leaving row is inert.
 *
 * Rows only slide when `order` (the list's ids, in order) changes: anything else that moves
 * them, such as the note panel narrowing the column, just moves them.
 */
export function RowMotion({
  delay,
  order,
  children,
}: {
  delay: number
  order: string
  children: ReactNode
}) {
  const present = useIsPresent()
  return (
    <motion.div
      layout="position"
      layoutDependency={order}
      inert={!present}
      data-row-leaving={present ? undefined : true}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { ...SPRING.smooth, delay } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={SPRING.smooth}
    >
      {children}
    </motion.div>
  )
}
