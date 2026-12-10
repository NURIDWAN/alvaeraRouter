import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  login,
  logout,
  me,
  register,
  type Session,
} from '@/features/auth/api'
import { WalletPanel } from '@/features/wallet/WalletPanel'
import { ApiError, apiErrorMessage } from '@/lib/api'

type Mode = 'login' | 'register'

const inputClass =
  'mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900'

export default function App() {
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
      setNotice('Kamu sudah keluar.')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setSession(null)
        setNotice('Sesi sudah berakhir. Silakan masuk kembali.')
      } else {
        setError(apiErrorMessage(cause))
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (session?.role === 'customer') {
    return (
      <main className="min-h-dvh bg-slate-100 px-5 py-8">
        <div className="mx-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="text-sm font-semibold text-slate-600">AlvaeraRouter</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Halo, {session.name}</h1>
            </div>
            <Button disabled={submitting} onClick={signOut}>
              {submitting ? 'Sedang keluar…' : 'Keluar'}
            </Button>
          </header>
          {error && <p role="alert" className="mb-4 text-sm text-red-800">{error}</p>}
          <WalletPanel key={session.id} session={session} />
        </div>
      </main>
    )
  }

  const registering = mode === 'register'
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-5 py-12">
      <section
        aria-labelledby="auth-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white px-6 py-8 shadow-sm sm:px-9"
      >
        <p className="text-sm font-semibold text-slate-600">AlvaeraRouter</p>

        {loadingSession ? (
          <h1 id="auth-title" className="mt-3 text-2xl font-semibold" role="status">
            Memeriksa sesi…
          </h1>
        ) : session ? (
          <>
            <h1 id="auth-title" className="mt-3 text-2xl font-semibold tracking-tight">
              Halo, {session.name}
            </h1>
            <p className="mt-2 break-words text-sm text-slate-600">{session.email}</p>
            <Button className="mt-6" disabled={submitting} onClick={signOut}>
              {submitting ? 'Sedang keluar…' : 'Keluar'}
            </Button>
          </>
        ) : (
          <>
            <h1 id="auth-title" className="mt-3 text-2xl font-semibold tracking-tight">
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
                  <p id="password-hint" className="mt-2 text-sm text-slate-600">Gunakan 15–128 karakter.</p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Memproses…' : registering ? 'Daftar' : 'Masuk'}
              </Button>
            </form>
            <div className="mt-5 flex flex-wrap gap-x-2 text-sm text-slate-600">
              <span>{registering ? 'Sudah punya akun?' : 'Belum punya akun?'}</span>
              <button
                type="button"
                className="font-medium text-slate-900 underline underline-offset-4 focus-visible:outline-2 disabled:opacity-60"
                disabled={submitting}
                onClick={() => switchMode(registering ? 'login' : 'register')}
              >
                {registering ? 'Masuk' : 'Daftar'}
              </button>
            </div>
          </>
        )}

        {notice && <p role="status" className="mt-5 text-sm text-emerald-800">{notice}</p>}
        {error && <p role="alert" className="mt-5 text-sm text-red-800">{error}</p>}
      </section>
    </main>
  )
}
