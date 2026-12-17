import type { CSSProperties } from 'react'
import mark from '@/assets/alvaera-mark.svg?no-inline'
import { cn } from '@/lib/utils'

export function Logo({ layout = 'horizontal', variant = 'brand', decorative = false, className }: {
  layout?: 'symbol' | 'horizontal'
  variant?: 'brand' | 'monochrome'
  decorative?: boolean
  className?: string
}) {
  const symbolOnly = layout === 'symbol'
  return <span className={cn('alvaera-logo', className)} data-color={variant} aria-hidden={decorative || undefined}
    role={symbolOnly && !decorative ? 'img' : undefined} aria-label={symbolOnly && !decorative ? 'AlvaeraRouter' : undefined}>
    <span className="alvaera-logo-symbol" aria-hidden="true" style={{ '--alvaera-mark': `url("${mark}")` } as CSSProperties} />
    {!symbolOnly && <span>AlvaeraRouter</span>}
  </span>
}
