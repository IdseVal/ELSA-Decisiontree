'use client'

import { Tabs as TabsPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export const Tabs = TabsPrimitive.Root

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex w-full items-center gap-1 rounded-full border border-elsa-rule bg-elsa-bezel-shell p-1 font-elsa-body',
        className,
      )}
      {...props}
    />
  )
}

export function TabsTrigger({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'elsa-motion inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-elsa-body text-xs font-medium text-elsa-text-muted',
        'transition-[background-color,color,box-shadow,transform] duration-200 ease-elsa-tactile active:scale-[0.98]',
        'hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        'data-[state=active]:border data-[state=active]:border-elsa-rule-soft data-[state=active]:bg-elsa-surface data-[state=active]:text-elsa-text data-[state=active]:shadow-elsa-soft',
        'disabled:pointer-events-none disabled:opacity-45',
        className,
      )}
      {...props}
    />
  )
}

export function TabsContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn(
        'mt-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
        className,
      )}
      {...props}
    />
  )
}
