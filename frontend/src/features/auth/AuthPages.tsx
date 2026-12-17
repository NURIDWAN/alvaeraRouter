import { useState, type FormEvent } from 'react'
import { CircleAlert, Eye, EyeOff, KeyRound, Lock, MailCheck, UserRoundPlus } from 'lucide-react'
import { AuthFooter, Brand } from '@/components/layout/SiteChrome'
import { Logo } from '@/components/gateway/Logo'
import { Button } from '@/components/ui/button'
import { href, navigate } from '@/lib/routes'
import { apiErrorMessage } from '@/lib/api'
import { login, register, type Session } from './api'
import { ProviderLogo } from '@/components/gateway/ProviderLogo'

export const authPaths = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email']

const content = {
  '/login': { title: 'Welcome back', description: 'Sign in to your AlvaeraRouter workspace.', icon: Lock },
  '/register': { title: 'Create your account', description: 'Start using the unified gateway with a single API key.', icon: UserRoundPlus },
  '/forgot-password': { title: 'Reset your password', description: 'Enter the work email associated with your account.', icon: Lock },
  '/reset-password': { title: 'Choose a new password', description: 'Use at least 15 characters and a password you haven’t used before.', icon: KeyRound },
  '/verify-email': { title: 'Check your inbox', description: 'A verification email would contain a link to activate your workspace.', icon: MailCheck },
} as const

function rememberedEmail() {
  try { return localStorage.getItem('alvaera-remembered-email') ?? '' } catch { return '' }
}

function PasswordField({ id, label, placeholder, registering, confirm, error, onInput }: {
  id: string; label: string; placeholder: string; registering?: boolean; confirm?: boolean; error?: string; onInput?: () => void
}) {
  const [visible, setVisible] = useState(false)
  return <label className="auth-field" htmlFor={id}>{label}
    <span className="password-control">
      <input name={id} id={id} type={visible ? 'text' : 'password'} placeholder={placeholder} className="gateway-control"
        minLength={registering ? 15 : undefined} maxLength={registering ? 128 : undefined} autoComplete={registering ? 'new-password' : 'current-password'} aria-invalid={Boolean(error)}
        aria-describedby={error ? id + '-error' : undefined} onInput={onInput} required />
      <button aria-label={(visible ? 'Hide ' : 'Show ') + (confirm ? 'confirmation password' : 'password')} aria-pressed={visible} type="button" onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </span>
    {error && <span id={id + '-error'} className="text-destructive" role="alert">{error}</span>}
  </label>
}

export function AuthPages({ path, next, onLogin, sessionError, signedOutNotice, onRegistered, registeredEmail }: {
  path: string; next: string; onLogin: (session: Session) => void; sessionError: string; signedOutNotice: string; onRegistered: (email: string) => void; registeredEmail: string
}) {
  const [email, setEmail] = useState(() => registeredEmail || rememberedEmail())
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const mode = path as keyof typeof content
  const active = content[mode]
  const Icon = active.icon
  const signIn = mode === '/login'
  const registering = mode === '/register'
  const forgot = mode === '/forgot-password'
  const reset = mode === '/reset-password'
  const verification = mode === '/verify-email'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password') ?? '')
    setNotice('')
    setError('')
    setMismatch(false)
    if (forgot || reset) {
      if (reset && password !== fields.get('confirm-password')) setMismatch(true)
      else setNotice(forgot ? 'Password recovery is unavailable on this gateway. Contact your workspace operator.' : 'Password reset is unavailable on this gateway.')
      return
    }

    setSubmitting(true)
    try {
      if (registering) {
        const profile = await register(String(fields.get('name')), email, password)
        onRegistered(profile.email)
        navigate('/login?registered=1')
      } else {
        const profile = await login(email, password)
        try {
          if (fields.has('remember')) localStorage.setItem('alvaera-remembered-email', email)
          else localStorage.removeItem('alvaera-remembered-email')
        } catch {
          // Local email autofill is optional.
        }
        onLogin(profile)
        const allowedNext = profile.role === 'admin' ? /^\/admin(?:\/|$)/ : /^\/workspace(?:\/|$)/
        navigate(allowedNext.test(next) ? next : profile.role === 'admin' ? '/admin/models' : '/workspace')
      }
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setSubmitting(false)
    }
  }

  return <div className="auth-shell">
    <header className="gateway-header auth-header"><Brand /><a href={href('/docs?topic=support')}><span className="auth-help-desktop">Need help? Contact support</span><span className="auth-help-mobile">Help</span></a></header>
    <main className="auth-layout" id="main-content">
      <div className="auth-primary">
        <div className="auth-content">
          <span className="auth-mark"><Icon size={23} aria-hidden /></span>
          <p className="eyebrow">Workspace access</p>
          <h1 id="page-title">{active.title}</h1>
          <p className="heading-description">{active.description}</p>
          {verification ? <div className="form-stack">
            <p className="gateway-notice"><CircleAlert size={18} className="status-warning shrink-0" aria-hidden />Email verification is unavailable on this gateway.</p>
            <a className="gateway-button" href="mailto:">Open email app</a>
            <button type="button" className="auth-link" onClick={() => setNotice('Verification emails are unavailable. Contact your workspace operator to review your account.')}>Resend verification email</button>
            {notice && <p className="gateway-notice" role="status">{notice}</p>}
            <a className="auth-link" href={href('/register')}>Wrong address? Change email</a>
          </div> : (
            <form className="auth-form" onSubmit={(event) => void submit(event)}>
              {registering && <label className="auth-field">Full name<input name="name" className="gateway-control" placeholder="Alex Morgan" autoComplete="name" maxLength={100} required /></label>}
              {!reset && <label className="auth-field">Work email<input className="gateway-control" type="email" autoComplete={signIn ? 'username' : 'email'} placeholder="alex@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>}
              {!forgot && <PasswordField id="password" label={reset ? 'New password' : 'Password'} placeholder={registering ? 'At least 15 characters' : reset ? 'Enter a new password' : 'Enter your password'} registering={registering || reset} />}
              {reset && <PasswordField id="confirm-password" label="Confirm password" placeholder="Re-enter your password" registering confirm
                error={mismatch ? 'Passwords don’t match. Re-enter your new password.' : undefined} onInput={() => setMismatch(false)} />}
              {signIn && <div className="auth-options">
                <label><input name="remember" type="checkbox" defaultChecked={Boolean(rememberedEmail())} /> Remember email</label>
                <a className="auth-link" href={href('/forgot-password')}>Forgot password?</a>
              </div>}
              {registering && <p className="auth-terms">By creating an account, you agree to the <a href={href('/docs?topic=terms')}>Terms</a> and <a href={href('/docs?topic=privacy')}>Privacy Policy</a>.</p>}
              {(error || sessionError) && <p className="text-destructive text-sm" role="alert">{error || sessionError}</p>}
              {(notice || signedOutNotice) && <p className="gateway-notice" role="status">{notice || signedOutNotice}</p>}
              <Button disabled={submitting} type="submit">{submitting ? 'Please wait…' : registering ? 'Create account' : forgot ? 'Send reset link' : reset ? 'Update password' : 'Sign in'}</Button>
              <a className="auth-link" href={href(signIn ? '/register' : '/login')}>{signIn ? 'New to AlvaeraRouter? Create an account' : registering ? 'Already have an account? Sign in' : 'Back to sign in'}</a>
            </form>
          )}
        </div>
      </div>
      <aside className="auth-aside">
        <div>
          <p className="eyebrow">AlvaeraRouter · Developer workspace</p>
          <h2>Build with any model.</h2>
          <p>One endpoint for inference, routing, and usage across providers.</p>
          <div className="auth-endpoint"><div className="section-heading"><span className="eyebrow">Gateway endpoint</span><Logo layout="symbol" decorative className="auth-endpoint-logo" /></div><code>POST /v1/chat/completions</code><a className="mono-label text-success" href={href('/status')}>● System status</a></div>
          <div className="auth-providers">{['DeepSeek', 'Anthropic', 'OpenAI'].map((name) => <ProviderLogo name={name} key={name} />)}</div>
        </div>
      </aside>
    </main>
    <AuthFooter />
  </div>
}
