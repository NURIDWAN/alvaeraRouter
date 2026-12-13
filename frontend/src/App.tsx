import { lazy, useEffect, useState, type FormEvent } from 'react'
import { DashboardLayout, type CustomerPage } from '@/components/layout/DashboardLayout'
import { Attribution, Brand, initialTheme, ThemeButton } from '@/components/layout/SiteChrome'
import { DashboardContent } from '@/components/layout/DashboardContent'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  login,
  logout,
  me,
  register,
  type Session,
} from '@/features/auth/api'
import { ApiError, apiErrorMessage } from '@/lib/api'

const Admin = lazy(() => import('@/features/mvp/Admin').then((module) => ({ default: module.Admin })))
const AI = lazy(() => import('@/features/mvp/AI').then((module) => ({ default: module.AI })))
const Containers = lazy(() => import('@/features/mvp/Containers').then((module) => ({ default: module.Containers })))
const Overview = lazy(() => import('@/features/mvp/Overview').then((module) => ({ default: module.Overview })))
const WalletPanel = lazy(() => import('@/features/wallet/WalletPanel').then((module) => ({ default: module.WalletPanel })))
const Roadmap = lazy(() => import('@/features/mvp/Roadmap'))

type Mode = 'login' | 'register'
const inputClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm'

export default function App() {
  const [tab, setTab] = useState<CustomerPage>('overview')
  const [theme, setTheme] = useState(initialTheme)
  const [mode, setMode] = useState<Mode>('login')
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    // Muat profil ketika halaman dibuka kembali. Cookie sesi tetap dikelola browser.
    void me(controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) setSession(profile)
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) return
        setError(apiErrorMessage(cause))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSession(false)
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    try {
      localStorage.setItem('alvaera-theme', next)
    } catch {
      // Apply the theme for the current page even when storage is unavailable.
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setPassword('')
    setNotice('')
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'register') {
        const profile = await register(name, email, password)
        // Registrasi selesai tanpa sesi. Pengguna masuk lewat form login.
        setMode('login')
        setEmail(profile.email)
        setName('')
        setNotice('Akun berhasil dibuat. Silakan masuk.')
      } else {
        setSession(await login(email, password))
      }
      setPassword('')
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setSubmitting(false)
    }
  }

  async function signOut() {
    if (!session || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await logout(session.csrf_token)
      setSession(null)
      setTab('overview')
      setNotice('Kamu sudah keluar.')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setSession(null)
        setTab('overview')
        setNotice('Sesi sudah berakhir. Silakan masuk kembali.')
      } else {
        setError(apiErrorMessage(cause))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (session) {
    const admin = session.role === 'admin'
    return (
      <DashboardLayout
        page={admin ? 'catalog' : tab}
        admin={admin}
        account={session.name}
        signingOut={submitting}
        onNavigate={setTab}
        onSignOut={signOut}
        theme={theme}
        onToggleTheme={toggleTheme}
      >
        {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
        <DashboardContent key={admin ? 'catalog' : tab}>
          {admin ? <Admin csrf={session.csrf_token} /> : (
            <>
              {tab === 'overview' && <Overview onNavigate={setTab} />}
              {tab === 'wallet' && <WalletPanel key={session.id} session={session} />}
              {tab === 'ai' && <AI csrf={session.csrf_token} />}
              {tab === 'containers' && <Containers csrf={session.csrf_token} owner={session.id} />}
              {tab === 'roadmap' && <Roadmap onNavigate={setTab} />}
            </>
          )}
        </DashboardContent>
      </DashboardLayout>
    )
  }

  const registering = mode === 'register'
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="w-full max-w-md">
        <Card className="p-6 sm:p-9">
          <div className="mb-7 flex items-center justify-between gap-3">
            <Brand />
            <ThemeButton theme={theme} onToggle={toggleTheme} />
          </div>
          {loadingSession ? (
            <h1 className="text-2xl font-semibold" role="status">
              Memeriksa sesi…
            </h1>
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">
                {registering ? 'Buat akun' : 'Masuk ke akun'}
              </h1>
              <form className="mt-6 space-y-4" onSubmit={submit}>
                {registering && (
                  <div>
                    <label className="block text-sm font-medium" htmlFor="auth-name">Nama</label>
                    <input id="auth-name" className={inputClass} autoComplete="name" required
                      value={name} onChange={(event) => setName(event.target.value)} />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium" htmlFor="auth-email">Email</label>
                  <input id="auth-email" className={inputClass} type="email" autoComplete="username" required
                    value={email} onChange={(event) => setEmail(event.target.value)} />
                </div>
                <div>
                  <label className="block text-sm font-medium" htmlFor="auth-password">Kata sandi</label>
                  <input id="auth-password" className={inputClass} type="password" required
                    autoComplete={registering ? 'new-password' : 'current-password'}
                    aria-describedby={registering ? 'password-hint' : undefined}
                    value={password} onChange={(event) => setPassword(event.target.value)} />
                  {registering && (
                    <p id="password-hint" className="mt-2 text-sm text-muted-foreground">Gunakan 15–128 karakter.</p>
                  )}
                </div>
                <Button type="submit" className="mt-1 min-h-11 w-full" disabled={submitting}>
                  {submitting ? 'Memproses…' : registering ? 'Daftar' : 'Masuk'}
                </Button>
              </form>
              <div className="mt-5 flex flex-wrap justify-center gap-x-2 text-sm text-muted-foreground">
                <span>{registering ? 'Sudah punya akun?' : 'Belum punya akun?'}</span>
                <button
                  type="button"
                  className="font-medium text-primary underline underline-offset-4 focus-visible:outline-2 disabled:opacity-60"
                  disabled={submitting}
                  onClick={() => switchMode(registering ? 'login' : 'register')}
                >
                  {registering ? 'Masuk' : 'Daftar'}
                </button>
              </div>
            </>
          )}

          {notice && <p role="status" className="mt-5 text-sm text-success">{notice}</p>}
          {error && <p role="alert" className="mt-5 text-sm text-destructive">{error}</p>}
        </Card>
        <div className="mt-5 text-center"><Attribution /></div>
      </div>
    </main>
  )
}
