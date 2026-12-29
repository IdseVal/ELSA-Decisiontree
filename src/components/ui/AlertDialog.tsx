'use client'

import { AlertDialog as AlertDialogPrimitive } from 'radix-ui'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'
import { buttonVariants } from './Button.tsx'

export const AlertDialog = AlertDialogPrimitive.Root
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger
export const AlertDialogPortal = AlertDialogPrimitive.Portal

export interface AlertDialogOverlayProps extends ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay> {
  editorUi?: boolean
}

export function AlertDialogOverlay({ className, editorUi = false, ...props }: AlertDialogOverlayProps) {
  return (
    <AlertDialogPrimitive.Overlay
      {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
      className={cn(
        'elsa-motion fixed inset-0 z-50 bg-elsa-veil backdrop-blur-md transition-opacity duration-200 ease-elsa',
        className,
      )}
      {...props}
    />
  )
}

export interface AlertDialogContentProps extends ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content> {
  editorUi?: boolean
  innerClassName?: string
}

export function AlertDialogContent({
  className,
  innerClassName,
  editorUi = false,
  children,
  ...props
}: AlertDialogContentProps) {
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay editorUi={editorUi} />
      <AlertDialogPrimitive.Content
        {...(editorUi ? { 'data-editor-ui': '' } : undefined)}
        data-surface-bezel="card"
        className={cn(
          'elsa-motion fixed top-1/2 left-1/2 z-50 w-[min(92vw,30rem)] -translate-x-1/2 -translate-y-1/2',
          'rounded-bezel-outer bg-elsa-bezel-shell p-1.5 shadow-elsa-float ring-1 ring-elsa-bezel-ring',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'rounded-bezel-inner border border-elsa-rule-soft bg-elsa-surface p-6 font-elsa-body text-elsa-text shadow-[inset_0_1px_0_var(--bezel-highlight)]',
            innerClassName,
          )}
        >
          {children}
        </div>
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  )
}

export function AlertDialogHeader({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('flex flex-col gap-2 text-left', className)} {...props} />
}

export function AlertDialogFooter({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('mt-6 flex flex-wrap items-center justify-end gap-2.5', className)} {...props} />
}

export function AlertDialogTitle({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      className={cn('font-elsa-heading text-lg leading-snug font-semibold text-elsa-text', className)}
      {...props}
    />
  )
}

export function AlertDialogDescription({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      className={cn('font-elsa-body text-sm leading-relaxed text-elsa-text-muted', className)}
      {...props}
    />
  )
}

export interface AlertDialogActionProps extends ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action> {
  variant?: 'primary' | 'secondary' | 'danger'
}

export function AlertDialogAction({ className, variant = 'primary', ...props }: AlertDialogActionProps) {
  return <AlertDialogPrimitive.Action className={cn(buttonVariants({ variant }), className)} {...props} />
}

export function AlertDialogCancel({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>) {
  return <AlertDialogPrimitive.Cancel className={cn(buttonVariants({ variant: 'outline' }), className)} {...props} />
}
