import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

const fieldSurface = [
  'w-full rounded-xl border border-elsa-rule bg-elsa-surface font-elsa-body text-sm text-elsa-text',
  'placeholder:text-elsa-text-muted',
  'transition-[border-color,background-color,box-shadow] duration-200 ease-elsa-tactile',
  'hover:border-elsa-accent-secondary-read/60',
  'focus-visible:border-elsa-accent-secondary-read focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
  'aria-[invalid=true]:border-elsa-danger aria-[invalid=true]:focus-visible:outline-elsa-danger-read',
  'disabled:cursor-not-allowed disabled:opacity-50',
]

export type InputProps = ComponentPropsWithoutRef<'input'>

export function Input({ className, type = 'text', ...props }: InputProps) {
  return <input type={type} className={cn(fieldSurface, 'h-10 px-3.5 py-2', className)} {...props} />
}

export type TextareaProps = ComponentPropsWithoutRef<'textarea'>

export function Textarea({ className, ...props }: TextareaProps) {
  return <textarea className={cn(fieldSurface, 'min-h-24 resize-y px-3.5 py-2.5 leading-relaxed', className)} {...props} />
}
