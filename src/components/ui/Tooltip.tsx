'use client'

import { Tooltip as TooltipPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export const TooltipProvider = TooltipPrimitive.Provider
export const Tooltip = TooltipPrimitive.Root
export const TooltipTrigger = TooltipPrimitive.Trigger

export interface TooltipContentProps extends ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> {
  editorUi?: boolean
}

export function TooltipContent({
  className,
  sideOffset = 6,
  editorUi = false,
  ...props
}: TooltipContentProps) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        sideOffset={sideOffset}
        className={cn(
          'elsa-motion z-60 max-w-xs rounded-full bg-elsa-text px-3 py-1.5 font-elsa-body text-xs leading-snug text-elsa-bg shadow-elsa-soft',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}
