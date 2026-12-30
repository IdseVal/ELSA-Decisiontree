import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '../../lib/cn.ts'

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border font-elsa-body font-medium whitespace-nowrap transition-colors duration-200 ease-elsa-tactile',
  {
    variants: {
      variant: {
        default: 'border-elsa-rule bg-elsa-surface px-3 py-0.5 text-xs text-elsa-text',
        accent: 'border-transparent bg-elsa-accent px-3 py-0.5 text-xs text-elsa-on-accent',
        secondary: 'border-elsa-rule-soft bg-elsa-wash-secondary px-3 py-0.5 text-xs text-elsa-accent-secondary-read',
        outline: 'border-elsa-rule bg-transparent px-3 py-0.5 text-xs text-elsa-text-muted',
        danger: 'border-elsa-danger/30 bg-elsa-wash-danger px-3 py-0.5 text-xs text-elsa-danger-read',
        eyebrow:
          'border-elsa-rule-soft bg-elsa-wash-secondary px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-elsa-accent-secondary-read',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps extends ComponentPropsWithoutRef<'span'>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
