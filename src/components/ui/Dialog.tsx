'use client'

import { X } from '@phosphor-icons/react/dist/ssr/X'
import { Dialog as DialogPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogPortal = DialogPrimitive.Portal
export const DialogClose = DialogPrimitive.Close

export interface DialogOverlayProps extends ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay> {
  editorUi?: boolean
}

export function DialogOverlay({ className, editorUi = false, ...props }: DialogOverlayProps) {
  return (
    <DialogPrimitive.Overlay
      {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
      className={cn(
        'elsa-motion fixed inset-0 z-50 bg-elsa-veil backdrop-blur-md transition-opacity duration-200 ease-elsa',
        className,
      )}
      {...props}
    />
  )
}

export interface DialogContentProps extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  editorUi?: boolean
  closeLabel?: string
  hideClose?: boolean
  innerClassName?: string
}

export function DialogContent({
  className,
  innerClassName,
  children,
  editorUi = false,
  closeLabel = 'Close',
  hideClose = false,
  ...props
}: DialogContentProps) {
  return (
    <DialogPortal>
      <DialogOverlay editorUi={editorUi} />
      <DialogPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        data-surface-bezel="card"
        className={cn(
          'elsa-motion fixed top-1/2 left-1/2 z-50 w-[min(92vw,34rem)] -translate-x-1/2 -translate-y-1/2',
          'rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-float ring-1 ring-elsa-bezel-ring',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'relative rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface p-6 font-elsa-body text-elsa-text shadow-[inset_0_1px_0_var(--bezel-highlight)]',
            innerClassName,
          )}
        >
          {children}
          {!hideClose ? (
            <DialogPrimitive.Close
              aria-label={closeLabel}
              className="elsa-motion absolute top-4 right-4 inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-bg text-elsa-text-muted transition-colors duration-200 ease-elsa-tactile hover:border-elsa-accent-secondary-read hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read"
            >
              <X size={16} weight="light" aria-hidden="true" />
            </DialogPrimitive.Close>
          ) : null}
        </div>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

export function DialogHeader({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('flex flex-col gap-1.5 pr-8 text-left', className)} {...props} />
}

export function DialogFooter({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('mt-6 flex flex-wrap items-center justify-end gap-2.5', className)} {...props} />
}

export function DialogTitle({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('font-elsa-heading text-lg leading-snug font-semibold text-elsa-text', className)}
      {...props}
    />
  )
}

export function DialogDescription({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('font-elsa-body text-sm leading-relaxed text-elsa-text-muted', className)}
      {...props}
    />
  )
}

export const Sheet = DialogPrimitive.Root
export const SheetTrigger = DialogPrimitive.Trigger
export const SheetClose = DialogPrimitive.Close

export interface SheetContentProps extends DialogContentProps {
  side?: 'right' | 'left' | 'bottom'
}

const sheetPosition: Record<NonNullable<SheetContentProps['side']>, string> = {
  right: 'inset-y-3 right-3 left-auto top-3 translate-x-0 translate-y-0 w-[min(92vw,28rem)]',
  left: 'inset-y-3 left-3 right-auto top-3 translate-x-0 translate-y-0 w-[min(92vw,28rem)]',
  bottom: 'inset-x-3 bottom-3 top-auto left-3 translate-x-0 translate-y-0 w-auto max-h-[85dvh]',
}

export function SheetContent({
  side = 'right',
  className,
  innerClassName,
  children,
  editorUi = false,
  closeLabel = 'Close',
  hideClose = false,
  ...props
}: SheetContentProps) {
  return (
    <DialogPortal>
      <DialogOverlay editorUi={editorUi} />
      <DialogPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        data-surface-bezel="card"
        data-sheet-side={side}
        className={cn(
          'elsa-motion fixed z-50 flex flex-col rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-float ring-1 ring-elsa-bezel-ring',
          sheetPosition[side],
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'relative flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface p-6 font-elsa-body text-elsa-text shadow-[inset_0_1px_0_var(--bezel-highlight)]',
            innerClassName,
          )}
        >
          {children}
          {!hideClose ? (
            <DialogPrimitive.Close
              aria-label={closeLabel}
              className="elsa-motion absolute top-4 right-4 inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-bg text-elsa-text-muted transition-colors duration-200 ease-elsa-tactile hover:border-elsa-accent-secondary-read hover:text-elsa-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read"
            >
              <X size={16} weight="light" aria-hidden="true" />
            </DialogPrimitive.Close>
          ) : null}
        </div>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}
