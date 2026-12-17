import { Menu, Moon, Sun, X } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/gateway/Logo'
import { LinkButton } from '@/components/gateway/Surface'
import { href } from '@/lib/routes'

export type Theme = 'light' | 'dark'

export function initialTheme(): Theme {
  try {
    if (localStorage.getItem('alvaera-theme') === 'light') return 'light'
  } catch {
    // Browser storage can be unavailable.
  }
  return 'dark'
}

export function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const label = theme === 'light' ? 'Use dark theme' : 'Use light theme'
  const Icon = theme === 'light' ? Moon : Sun
  return <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onToggle}><Icon size={18} aria-hidden /></Button>
}

export function Brand() {
  return <a href={href('/')} className="gateway-brand"><Logo /></a>
}

export function Attribution() {
  return <a className="underline underline-offset-4 hover:text-foreground" href="https://shadcndashboard.dev/">Shadcn Dashboard</a>
}

const publicLinks = [
  ['/models', 'Models'], ['/providers', 'Providers'], ['/pricing', 'Pricing'], ['/docs', 'Docs'],
  ['/playground', 'Playground'], ['/status', 'Status'],
]

export function PublicHeader({ path, signedIn }: { path: string; signedIn: boolean }) {
  const menu = useRef<HTMLDialogElement>(null)
  const links = publicLinks.map(([url, label]) => <a key={url} href={href(url)} aria-current={path === url || path.startsWith(url + '/') ? 'page' : undefined} onClick={() => menu.current?.close()}>{label}</a>)
  return <header className="gateway-header public-header">
    <Brand />
    <nav className="public-desktop" aria-label="Primary navigation">
      {links}<a href={href(signedIn ? '/workspace' : '/login')}>{signedIn ? 'Workspace' : 'Sign in'}</a>
      <LinkButton to={signedIn ? '/workspace/keys' : '/register'}>Get API key</LinkButton>
    </nav>
    <Button className="public-menu-button" variant="ghost" size="icon" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}><Menu size={22} /></Button>
    <dialog ref={menu} className="gateway-dialog public-mobile-menu" aria-label="Site navigation">
      <div className="section-heading"><Brand /><Button variant="ghost" size="icon" aria-label="Close navigation" onClick={() => menu.current?.close()}><X size={20} /></Button></div>
      <nav aria-label="Mobile navigation" onClick={(event) => { if ((event.target as HTMLElement).closest('a')) menu.current?.close() }}>
        {links}<a href={href(signedIn ? '/workspace' : '/login')}>{signedIn ? 'Workspace' : 'Sign in'}</a>
        <LinkButton to={signedIn ? '/workspace/keys' : '/register'}>Get API key</LinkButton>
      </nav>
    </dialog>
  </header>
}

const footerGroups = [
  ['Product', ['Models', '/models'], ['Playground', '/playground'], ['Pricing', '/pricing']],
  ['Developers', ['Documentation', '/docs'], ['API reference', '/docs?topic=reference'], ['Status', '/status']],
  ['Company', ['About', '/'], ['Privacy', '/docs?topic=privacy'], ['Terms', '/docs?topic=terms']],
  ['Support', ['Contact', '/docs?topic=support'], ['Community', '/docs?topic=support'], ['Changelog', '/docs?topic=changelog']],
] as const

export function PublicFooter() {
  return <footer className="public-footer">
    <div><a href={href('/')} className="footer-brand"><Logo variant="monochrome" /></a><p>One API for every model</p><a href={href('/status')}>System status</a></div>
    {footerGroups.map(([title, ...links]) => <div className="footer-group" key={title}><h2>{title}</h2>{links.map(([label, url]) => <a key={label} href={href(url)}>{label}</a>)}</div>)}
    <nav className="footer-mobile" aria-label="Footer"><a href={href('/docs')}>Docs</a><a href={href('/status')}>Status</a></nav>
  </footer>
}

export function AuthFooter() {
  return <footer className="auth-footer">
    <span className="auth-footer-brand"><Logo layout="symbol" variant="monochrome" decorative />© 2026 AlvaeraRouter</span>
    <nav aria-label="Footer"><a href={href('/docs?topic=privacy')}>Privacy</a><a href={href('/docs?topic=terms')}>Terms</a><a href={href('/status')}>Status</a></nav>
  </footer>
}
