'use client'

import { MotionConfig, motion, type HTMLMotionProps, type Transition } from 'motion/react'
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { cn } from '../../lib/cn.ts'

/** Custom cubic-bezier easing curves (no default linear/ease-in-out). */
export const ELSA_EASE = {
  fluid: [0.32, 0.72, 0, 1] as const,
  tactile: [0.2, 0.8, 0.2, 1] as const,
}

/** Spring physics presets shared across V2 micro-interactions and layout transitions. */
export const ELSA_SPRINGS = {
  tactile: { type: 'spring', stiffness: 460, damping: 32, mass: 0.7 },
  panel: { type: 'spring', stiffness: 360, damping: 30, mass: 0.85 },
  fluid: { type: 'spring', stiffness: 280, damping: 28, mass: 1 },
  gentle: { type: 'spring', stiffness: 210, damping: 26, mass: 1 },
} as const satisfies Record<string, Transition>

/** Root motion provider enforcing `prefers-reduced-motion` across all V2 motion primitives. */
export function MotionProvider({
  children,
  reducedMotion = 'user',
}: {
  children: ReactNode
  reducedMotion?: 'user' | 'always' | 'never'
}) {
  return (
    <MotionConfig reducedMotion={reducedMotion} transition={ELSA_SPRINGS.fluid}>
      {children}
    </MotionConfig>
  )
}

export interface SurfaceBezelProps extends ComponentPropsWithoutRef<'div'> {
  variant?: 'card' | 'panel'
  editorUi?: boolean
  innerClassName?: string
}

/** Double-Bezel container: hairline outer shell enclosing a concentric elevated inner core. */
export function SurfaceBezel({
  variant = 'card',
  editorUi = false,
  className,
  innerClassName,
  children,
  ...props
}: SurfaceBezelProps) {
  const outerRadius = variant === 'panel' ? 'rounded-panel-outer shadow-elsa-soft' : 'rounded-bezel-outer shadow-elsa-float'
  const innerRadius = variant === 'panel' ? 'rounded-panel-inner' : 'rounded-bezel-inner'

  return (
    <div
      {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
      data-surface-bezel={variant}
      className={cn('bg-elsa-bezel-shell p-1.5 ring-1 ring-elsa-bezel-ring', outerRadius, className)}
      {...props}
    >
      <div
        className={cn(
          'border border-elsa-rule-soft bg-elsa-surface text-elsa-text shadow-[inset_0_1px_0_var(--bezel-highlight)]',
          innerRadius,
          innerClassName,
        )}
      >
        {children}
      </div>
    </div>
  )
}

export interface FluidPanelProps extends HTMLMotionProps<'div'> {
  editorUi?: boolean
}

/** Animated panel container using GPU-only transform and opacity spring physics. */
export function FluidPanel({ editorUi = false, className, children, ...props }: FluidPanelProps) {
  return (
    <motion.div
      {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
      initial={{ opacity: 0, y: 10, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.985 }}
      transition={ELSA_SPRINGS.panel}
      className={cn('elsa-motion', className)}
      {...props}
    >
      {children}
    </motion.div>
  )
}

export type TactileButtonProps = HTMLMotionProps<'button'>

/** Spring-driven tactile button for high-touch interactive triggers. */
export function TactileButton({ className, type = 'button', children, ...props }: TactileButtonProps) {
  return (
    <motion.button
      type={type}
      whileHover={{ scale: 1.015 }}
      whileTap={{ scale: 0.975 }}
      transition={ELSA_SPRINGS.tactile}
      className={cn(
        'elsa-motion inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-elsa-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </motion.button>
  )
}

export interface StaggerListProps extends HTMLMotionProps<'div'> {
  staggerDelay?: number
}

/** Staggered entrance container for card grids, overview tiles, and option lists. */
export function StaggerList({ staggerDelay = 0.045, className, children, ...props }: StaggerListProps) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerDelay,
          },
        },
      }}
      className={cn('elsa-motion', className)}
      {...props}
    >
      {children}
    </motion.div>
  )
}

export type StaggerItemProps = HTMLMotionProps<'div'>

/** Child item paired with `StaggerList` for gentle spring-driven reveals. */
export function StaggerItem({ className, children, ...props }: StaggerItemProps) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 12 },
        visible: {
          opacity: 1,
          y: 0,
          transition: ELSA_SPRINGS.gentle,
        },
      }}
      className={cn('elsa-motion', className)}
      {...props}
    >
      {children}
    </motion.div>
  )
}
