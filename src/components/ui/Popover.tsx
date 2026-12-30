'use client'

import { Popover as PopoverPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export const Popover = PopoverPrimitive.Root
export const PopoverTrigger = PopoverPrimitive.Trigger
export const PopoverAnchor = PopoverPrimitive.Anchor
export const PopoverClose = PopoverPrimitive.Close

export interface PopoverContentProps extends ComponentPropsWithoutRef<typeof PopoverPrimitive.Content> {
  editorUi?: boolean
  innerClassName?: string
}

export function PopoverContent({
  className,
  innerClassName,
  align = 'center',
  sideOffset = 8,
  editorUi = false,
  children,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        data-surface-bezel="panel"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'elsa-motion z-40 w-80 max-w-[calc(100vw-2rem)] rounded-panel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-soft ring-1 ring-elsa-bezel-ring',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'rounded-panel-inner border border-elsa-rule-soft bg-elsa-surface p-4 font-elsa-body text-sm text-elsa-text shadow-[inset_0_1px_0_var(--bezel-highlight)]',
            innerClassName,
          )}
        >
          {children}
        </div>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
