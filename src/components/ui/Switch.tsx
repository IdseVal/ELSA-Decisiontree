'use client'

import { Switch as SwitchPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export type SwitchProps = ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>

export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'elsa-motion peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-elsa-rule-soft bg-elsa-rule transition-colors duration-200 ease-elsa-tactile',
        'data-[state=checked]:border-elsa-accent-secondary data-[state=checked]:bg-elsa-accent-secondary',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'elsa-motion pointer-events-none block size-5 rounded-full bg-elsa-surface shadow-elsa-soft',
          'transition-transform duration-200 ease-elsa-tactile',
          'data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5',
        )}
      />
    </SwitchPrimitive.Root>
  )
}
