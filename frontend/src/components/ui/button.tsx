import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Button({ className, type = 'button', ...props }: ComponentProps<'button'>) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(
        'rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground',
        'hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60',
        className,
      )}
      {...props}
    />
  )
}
