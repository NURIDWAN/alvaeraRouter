import { Logo } from '@/components/gateway/Logo'
import { lazy, useEffect, useState } from 'react'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { DashboardContent } from '@/components/layout/DashboardContent'
import { initialTheme } from '@/components/layout/SiteChrome'
import { AuthPages, authPaths } from '@/features/auth/AuthPages'
import { logout, me, type Session } from '@/features/auth/api'
import { PublicPages } from '@/features/public/PublicPages'
import { ApiError, apiErrorMessage } from '@/lib/api'
import { navigate, useRoute } from '@/lib/routes'

const AdminPages = lazy(() => import('@/features/workspace/AdminPages').then((module) => ({ default: module.AdminPages })))
const WorkspacePages = lazy(() => import('@/features/workspace/WorkspacePages').then((module) => ({ default: module.WorkspacePages })))

export default function App() {
  const { path, params } = useRoute()
  const [theme, setTheme] = useState(initialTheme)
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const adminRoute = path === '/admin' || path.startsWith('/admin/')
  const workspaceRoute = path === '/workspace' || path.startsWith('/workspace/')
  const secureRoute = adminRoute || workspaceRoute
  const accountAdmin = session?.role === 'admin'
  const needsLogin = secureRoute && !checking && !session
  const wrongRole = secureRoute && !!session && adminRoute !== accountAdmin

  useEffect(() => {
    const controller = new AbortController()
    void me(controller.signal)
      .then((profile) => { if (!controller.signal.aborted) setSession(profile) })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || cause instanceof ApiError && cause.status === 401) return
        setError(apiErrorMessage(cause))
      })
      .finally(() => { if (!controller.signal.aborted) setChecking(false) })
    return () => controller.abort()
  }, [])

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  useEffect(() => {
    if (needsLogin) navigate('/login?next=' + encodeURIComponent(path))
    else if (wrongRole) navigate(accountAdmin ? '/admin/models' : '/workspace')
  }, [needsLogin, wrongRole, accountAdmin, path])

  useEffect(() => { window.scrollTo(0, 0) }, [path])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { localStorage.setItem('alvaera-theme', next) } catch {
      // The choice still applies for the current visit.
    }
  }

  async function signOut() {
    if (!session || signingOut) return
    setSigningOut(true)
    setError('')
    try {
      await logout(session.csrf_token)
      navigate('/login')
      setSession(null)
      setNotice('You signed out.')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        navigate('/login')
        setSession(null)
        setNotice('Your session expired. Sign in again.')
      } else setError(apiErrorMessage(cause))
    } finally {
      setSigningOut(false)
    }
  }

  if (secureRoute) {
    if (!session || wrongRole) return <main className="pending-page"><div className="brand-loading" role="status"><Logo layout="symbol" decorative />Checking your workspace session…</div></main>
    return <DashboardLayout path={path} admin={accountAdmin} account={session.name} signingOut={signingOut}
      onSignOut={() => void signOut()} theme={theme} onToggleTheme={toggleTheme}>
      {error && <p role="alert" className="gateway-notice text-destructive">{error}</p>}
      <DashboardContent key={path}>
        {accountAdmin ? <AdminPages path={path} csrf={session.csrf_token} /> : <WorkspacePages path={path} session={session} theme={theme} onToggleTheme={toggleTheme} />}
      </DashboardContent>
    </DashboardLayout>
  }

  if (authPaths.includes(path)) return <AuthPages key={path} path={path} next={params.get('next') ?? ''} onLogin={(profile) => {
    setSession(profile)
    setError('')
    setNotice('')
    setRegisteredEmail('')
  }} sessionError={error} signedOutNotice={params.has('registered') && registeredEmail ? 'Account created. You can now sign in.' : notice}
  registeredEmail={params.has('registered') ? registeredEmail : ''} onRegistered={setRegisteredEmail} />

  return <PublicPages path={path} params={params} signedIn={Boolean(session)} />
}
