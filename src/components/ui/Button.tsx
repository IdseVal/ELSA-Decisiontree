import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../../lib/cn.ts'

export const buttonVariants = cva(
  [
    'group elsa-motion inline-flex shrink-0 cursor-pointer items-center justify-center gap-2',
    'rounded-full font-elsa-body font-medium whitespace-nowrap select-none',
    'transition-[transform,opacity,background-color,border-color,color] duration-200 ease-elsa-tactile',
    'active:scale-[0.98]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-elsa-accent-secondary-read',
    'disabled:pointer-events-none disabled:opacity-50',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-elsa-accent-secondary text-elsa-on-accent-secondary shadow-elsa-soft hover:opacity-95',
        secondary: 'bg-elsa-accent text-elsa-on-accent shadow-elsa-soft hover:opacity-95',
        outline:
          'border border-elsa-rule bg-elsa-surface text-elsa-text hover:border-elsa-accent-secondary-read hover:bg-elsa-wash-secondary',
        ghost: 'bg-transparent text-elsa-text-muted hover:bg-elsa-wash-secondary hover:text-elsa-text',
        danger: 'bg-elsa-danger text-elsa-on-danger shadow-elsa-soft hover:opacity-95',
      },
      size: {
        sm: 'h-9 px-4 text-xs',
        md: 'h-11 px-5 text-sm',
        lg: 'h-12 px-6 text-base',
        icon: 'size-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
)

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Optional nested circular icon island rendered flush at the trailing edge of the pill. */
  trailingIcon?: ReactNode
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  trailingIcon,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot.Root>
    )
  }

  return (
    <button
      type={type}
      data-ui-button=""
      className={cn(buttonVariants({ variant, size }), trailingIcon ? 'pr-2' : undefined, className)}
      {...props}
    >
      <span>{children}</span>
      {trailingIcon ? (
        <span
          aria-hidden="true"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-elsa-surface/20 transition-transform duration-200 ease-elsa-tactile group-hover:translate-x-0.5 group-hover:-translate-y-px group-hover:scale-105"
        >
          {trailingIcon}
        </span>
      ) : null}
    </button>
  )
}
