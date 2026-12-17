import { Logo } from '@/components/gateway/Logo'

export function HeroFallback({ hidden }: { hidden: boolean }) {
  return <div className="orbital-fallback" data-visible={!hidden} aria-hidden="true">
    <div className="orbital-fallback-ring" />
    <div className="orbital-fallback-ring" />
    <div className="orbital-fallback-ring" />
    <div className="orbital-fallback-core"><Logo layout="symbol" variant="monochrome" decorative /></div>
  </div>
}
