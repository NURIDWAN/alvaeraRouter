import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Adapted from Shadcn Dashboard's table primitives.
export function Table({ className, ...props }: ComponentProps<'table'> & { 'aria-labelledby': string }) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto rounded-lg border border-border focus-visible:outline-offset-0"
      role="region" aria-labelledby={props['aria-labelledby']} tabIndex={0}>
      <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  )
}

export function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return <th scope="col" className={cn('whitespace-nowrap bg-muted px-4 py-3 text-left font-medium text-muted-foreground', className)} {...props} />
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('border-t border-border px-4 py-3 align-middle', className)} {...props} />
}
