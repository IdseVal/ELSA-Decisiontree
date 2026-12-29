'use client'

import { Slider as SliderPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export type SliderProps = ComponentPropsWithoutRef<typeof SliderPrimitive.Root>

export function Slider({ className, defaultValue, value, ...props }: SliderProps) {
  const thumbCount = Math.max(1, value?.length ?? defaultValue?.length ?? 1)

  return (
    <SliderPrimitive.Root
      defaultValue={defaultValue}
      value={value}
      className={cn('relative flex w-full touch-none items-center select-none', className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-elsa-rule">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-elsa-accent-secondary" />
      </SliderPrimitive.Track>
      {Array.from({ length: thumbCount }, (_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          className={cn(
            'elsa-motion block size-5 cursor-pointer rounded-full border-2 border-elsa-accent-secondary bg-elsa-surface shadow-elsa-soft',
            'transition-transform duration-200 ease-elsa-tactile hover:scale-110',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
            'disabled:pointer-events-none disabled:opacity-50',
          )}
        />
      ))}
    </SliderPrimitive.Root>
  )
}
