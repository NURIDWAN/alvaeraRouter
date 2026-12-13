import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight, Boxes, KeyRound, LayoutDashboard, ListChecks, LogOut, Menu, Settings2, Wallet, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Attribution, Brand, ThemeButton, type Theme } from './SiteChrome'

const customerPages = {
  overview: { title: 'Ringkasan', icon: LayoutDashboard },
  wallet: { title: 'Wallet', icon: Wallet },
  ai: { title: 'Akses AI', icon: KeyRound },
  containers: { title: 'Container', icon: Boxes },
  roadmap: { title: 'Roadmap', icon: ListChecks },
} as const

const adminPages = { catalog: { title: 'Katalog AI', icon: Settings2 } } as const
const pages = { ...customerPages, ...adminPages }
export type CustomerPage = keyof typeof customerPages

type DashboardLayoutProps = {
  page: keyof typeof pages
  onNavigate: (page: CustomerPage) => void
  account: string
  admin: boolean
  signingOut: boolean
  onSignOut: () => void
  theme: Theme
  onToggleTheme: () => void
  children: ReactNode
}

// Adapts the upstream FullLayout's sidebar, header, content inset, and footer.
export function DashboardLayout({
  page, onNavigate, account, admin, signingOut, onSignOut, theme, onToggleTheme, children,
}: DashboardLayoutProps) {
  const menu = useRef<HTMLDialogElement>(null)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigateFromMenu = useRef(false)
  const previousPage = useRef(page)
  const sections = admin ? ['catalog'] as const : Object.keys(customerPages) as CustomerPage[]

  useEffect(() => {
    if (previousPage.current !== page && !menu.current?.open) heading.current?.focus()
    previousPage.current = page
  }, [page])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)')
    const closeOnDesktop = () => {
      if (desktop.matches) menu.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function navigation(mobile: boolean) {
    return (
      <nav className="grid gap-1.5" aria-label="Navigasi utama">
        {sections.map((id) => {
          const { title, icon: Icon } = pages[id]
          return (
            <button
              key={id}
              type="button"
              aria-current={page === id ? 'page' : undefined}
              onClick={() => {
                if (id !== 'catalog') onNavigate(id)
                if (mobile) {
                  navigateFromMenu.current = true
                  menu.current?.close()
                }
              }}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors',
                id === 'roadmap' && 'mt-3',
                page === id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon size={18} aria-hidden="true" />
              {title}
              {id === 'roadmap' && <ArrowUpRight className="ml-auto" size={15} aria-hidden="true" />}
            </button>
          )
        })}
      </nav>
    )
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)]">
      <a href="#main-content" onClick={() => heading.current?.focus()} className="sr-only z-20 rounded-md bg-card px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Lompat ke konten
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-7 overflow-y-auto border-r border-border bg-sidebar px-3.5 py-5 lg:flex">
        <div className="px-2"><Brand /></div>
        {navigation(false)}
        <div className="mt-auto border-t border-border px-2 pt-4"><Attribution /></div>
      </aside>
      <dialog
        ref={menu}
        aria-label="Menu dashboard"
        onClose={() => {
          if (navigateFromMenu.current || !menuTrigger.current?.getClientRects().length) {
            heading.current?.focus()
          } else {
            menuTrigger.current.focus()
          }
          navigateFromMenu.current = false
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) menu.current?.close()
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-foreground backdrop:bg-black/55"
      >
        <div className="h-full w-64 max-w-[85vw] space-y-8 overflow-y-auto border-r border-border bg-sidebar p-4">
          <div className="flex items-center justify-between gap-2">
            <Brand />
            <Button variant="ghost" size="icon" aria-label="Tutup menu" onClick={() => menu.current?.close()}>
              <X size={18} aria-hidden="true" />
            </Button>
          </div>
          {navigation(true)}
        </div>
      </dialog>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 flex min-h-16 items-center gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <Button ref={menuTrigger} variant="outline" size="icon" className="lg:hidden" aria-label="Buka menu"
            aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
            <Menu size={18} aria-hidden="true" />
          </Button>
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="hidden size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground sm:grid">
              {Array.from(account.trim())[0]?.toLocaleUpperCase('id-ID')}
            </span>
            <p className="truncate text-sm font-medium">{account}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeButton theme={theme} onToggle={onToggleTheme} />
            <Button variant="outline" disabled={signingOut} onClick={onSignOut}>
              <LogOut size={16} aria-hidden="true" />
              {signingOut ? 'Sedang keluar…' : 'Keluar'}
            </Button>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <h1 ref={heading} tabIndex={-1} className="mb-6 text-3xl font-semibold tracking-tight sm:text-4xl">
            {pages[page].title}
          </h1>
          {children}
        </main>
        <div className="mx-auto w-full max-w-7xl px-4 pb-6 sm:px-6 lg:hidden"><Attribution /></div>
      </div>
    </div>
  )
}
