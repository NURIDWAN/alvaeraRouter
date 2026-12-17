import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const variants = {
  primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
  outline: 'border-border bg-card text-foreground hover:bg-muted',
  ghost: 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
  danger: 'border-border bg-card text-destructive hover:bg-destructive/10',
}

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants
  size?: 'default' | 'icon'
}

export function Button({ className, type = 'button', variant = 'primary', size = 'default', ...props }: ButtonProps) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors disabled:opacity-60',
        size === 'icon' ? 'size-10' : 'min-h-10 px-3.5 py-2',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
