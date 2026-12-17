import { useEffect, useRef, type ReactNode } from 'react'
import { Activity, Boxes, Building2, ChartNoAxesColumn, KeyRound, LayoutDashboard, ListChecks, LogOut, Menu, ReceiptText, Route, Server, Settings, Users, Wallet, X, Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { href } from '@/lib/routes'
import { Attribution, Brand, ThemeButton, type Theme } from './SiteChrome'

const customerPages = [
  { id: 'overview', path: '/workspace', title: 'Overview', icon: LayoutDashboard },
  { id: 'ai', path: '/workspace/keys', title: 'API keys', icon: KeyRound },
  { id: 'usage', path: '/workspace/usage', title: 'Token usage', icon: ChartNoAxesColumn },
  { id: 'activity', path: '/workspace/activity', title: 'Request logs', icon: Activity },
  { id: 'wallet', path: '/workspace/credits', title: 'Credits', icon: Wallet },
  { id: 'billing', path: '/workspace/billing', title: 'Billing', icon: ReceiptText },
  { id: 'settings', path: '/workspace/settings', title: 'Settings', icon: Settings },
  { id: 'containers', path: '/workspace/containers', title: 'Containers', icon: Boxes },
  { id: 'roadmap', path: '/workspace/roadmap', title: 'Roadmap', icon: ListChecks },
] as const

const adminPages = [
  { id: 'overview', path: '/admin', title: 'Platform overview', mobileTitle: 'Overview', icon: LayoutDashboard },
  { id: 'users', path: '/admin/users', title: 'Users', icon: Users },
  { id: 'models', path: '/admin/models', title: 'Models', icon: Layers },
  { id: 'providers', path: '/admin/providers', title: 'Providers', icon: Building2 },
  { id: 'routing', path: '/admin/routing', title: 'Routing', icon: Route },
  { id: 'servers', path: '/admin/servers', title: 'Servers', icon: Server },
  { id: 'containers', path: '/admin/containers', title: 'Containers', icon: Boxes },
  { id: 'transactions', path: '/admin/transactions', title: 'Transactions', icon: ReceiptText },
  { id: 'monitoring', path: '/admin/monitoring', title: 'Monitoring', icon: Activity },
  { id: 'settings', path: '/admin/settings', title: 'Settings', icon: Settings },
] as const

export type CustomerPage = typeof customerPages[number]['id']
export function customerPath(page: CustomerPage) {
  return customerPages.find((item) => item.id === page)?.path ?? '/workspace'
}

export function DashboardLayout({ path, account, admin, signingOut, onSignOut, theme, onToggleTheme, children }: {
  path: string; account: string; admin: boolean; signingOut: boolean; onSignOut: () => void
  theme: Theme; onToggleTheme: () => void; children: ReactNode
}) {
  const drawer = useRef<HTMLDialogElement>(null)
  const accountMenu = useRef<HTMLDetailsElement>(null)
  const previousPath = useRef(path)
  const items = admin ? adminPages : customerPages
  const mobile = admin ? ['overview', 'users', 'models', 'transactions'] : ['overview', 'ai', 'usage', 'settings']
  const initials = account.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]?.toUpperCase()).join('')

  useEffect(() => {
    if (previousPath.current !== path) {
      drawer.current?.close()
      const title = document.getElementById('page-title')
      const destination = title ?? document.getElementById('main-content')
      destination?.focus()
    }
    previousPath.current = path
  }, [path])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)')
    const close = () => { if (desktop.matches) drawer.current?.close() }
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])

  useEffect(() => {
    function closeMenu(event: PointerEvent) {
      if (event.target instanceof Node && !accountMenu.current?.contains(event.target) && accountMenu.current) accountMenu.current.open = false
    }
    document.addEventListener('pointerdown', closeMenu)
    return () => document.removeEventListener('pointerdown', closeMenu)
  }, [])

  function navigation(compact = false) {
    return <nav className={compact ? 'workspace-bottom' : 'workspace-nav'} aria-label={compact ? 'Quick navigation' : 'Workspace navigation'}>
      {items.filter((item) => !compact || mobile.includes(item.id)).map((item) => {
        const active = path === item.path || item.id === 'activity' && path === '/workspace/request-states'
        const title = compact && 'mobileTitle' in item ? item.mobileTitle : item.title
        return <a key={item.path} href={href(item.path)} aria-current={active ? 'page' : undefined} onClick={() => drawer.current?.close()}>
          <item.icon size={18} aria-hidden /><span>{title}</span>
        </a>
      })}
    </nav>
  }

  return <div className="workspace-shell">
    <a className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-30 gateway-button" href="#main-content" onClick={(event) => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>Skip to content</a>
    <header className="gateway-header workspace-header">
      <Button variant="ghost" size="icon" className="workspace-menu-button" aria-label="Open workspace menu" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><Menu size={20} /></Button>
      <Brand />
      <a className="workspace-health mono-label" href={href('/status')}>● System status</a>
      <details className="account-menu" ref={accountMenu} onKeyDown={(event) => {
        if (event.key === 'Escape' && accountMenu.current) {
          accountMenu.current.open = false
          accountMenu.current.querySelector('summary')?.focus()
        }
      }}>
        <summary aria-label={`Account menu for ${account}`}>{initials || '–'}</summary>
        <div className="account-popover">
          <p>{account}</p>
          <ThemeButton theme={theme} onToggle={onToggleTheme} />
          <Button variant="ghost" disabled={signingOut} onClick={onSignOut}><LogOut size={16} aria-hidden />{signingOut ? 'Signing out…' : 'Sign out'}</Button>
        </div>
      </details>
    </header>
    <aside className="workspace-sidebar">
      <div><p className="eyebrow">{admin ? 'Platform admin' : 'Atlas Studio'}</p><h2>{admin ? 'Administration' : 'Workspace'}</h2></div>
      {navigation()}
      <div className="sidebar-footer"><span className="mono-label">{admin ? 'Admin' : 'Workspace'}</span><Attribution /></div>
    </aside>
    <dialog className="gateway-drawer" ref={drawer} aria-label="Workspace menu" onClick={(event) => {
      if (event.target === event.currentTarget) drawer.current?.close()
    }}>
      <div>
        <div className="section-heading"><Brand /><Button variant="ghost" size="icon" aria-label="Close menu" onClick={() => drawer.current?.close()}><X size={20} /></Button></div>
        {navigation()}
      </div>
    </dialog>
    <main id="main-content" tabIndex={-1} className="workspace-content">{children}</main>
    {navigation(true)}
  </div>
}
