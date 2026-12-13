import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Adapted from Shadcn Dashboard's card primitive.
export const cardClass = 'min-w-0 rounded-xl border border-border bg-card shadow-xs'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card" className={cn(cardClass, 'p-5', className)} {...props} />
}
