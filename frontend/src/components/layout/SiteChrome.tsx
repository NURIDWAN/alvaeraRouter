import { Moon, Network, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type Theme = 'light' | 'dark'

export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem('alvaera-theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Browser storage can be unavailable.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const label = theme === 'light' ? 'Aktifkan tema gelap' : 'Aktifkan tema terang'
  const Icon = theme === 'light' ? Moon : Sun
  return (
    <Button variant="outline" size="icon" aria-label={label} title={label} onClick={onToggle}>
      <Icon size={18} aria-hidden="true" />
    </Button>
  )
}

export function Brand() {
  return (
    <div className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Network size={19} aria-hidden="true" />
      </span>
      <span>AlvaeraRouter</span>
    </div>
  )
}

export function Attribution() {
  return (
    <footer className="text-xs text-muted-foreground">
      <a className="underline underline-offset-4 hover:text-foreground" href="https://shadcndashboard.dev/">
        Shadcn Dashboard
      </a>
    </footer>
  )
}
