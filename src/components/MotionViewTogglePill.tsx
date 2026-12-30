'use client'

import { MotionConfig, motion } from 'motion/react'
import { ELSA_SPRINGS } from './ui/MotionPrimitives.tsx'

export function MotionViewTogglePill() {
  return (
    <MotionConfig reducedMotion="user" transition={ELSA_SPRINGS.fluid}>
      <motion.span
        layoutId="elsa-view-toggle-pill"
        transition={ELSA_SPRINGS.fluid}
        className="view-toggle-pill"
        aria-hidden="true"
      />
    </MotionConfig>
  )
}

export default MotionViewTogglePill
