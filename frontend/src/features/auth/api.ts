export type Session = {
  id: string
  name: string
  email: string
  role: 'customer' | 'admin'
  csrf_token: string
}

export class AuthApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Path relatif lewat proxy Vite. Browser menyertakan cookie tanpa kode membaca token sesi.
  const timeout = AbortSignal.timeout(12_000)
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  })
  if (response.status === 204) return undefined as T

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new AuthApiError(response.status, payload?.error?.message ?? 'Layanan autentikasi tidak tersedia.')
  }
  if (!payload?.data) throw new Error('Respons server tidak valid.')
  return payload.data as T
}

function postJSON<T>(path: string, body: Record<string, string>) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function register(name: string, email: string, password: string) {
  return postJSON<Omit<Session, 'csrf_token'>>('/auth/register', { name, email, password })
}

export function login(email: string, password: string) {
  return postJSON<Session>('/auth/login', { email, password })
}

export function me(signal: AbortSignal) {
  return request<Session>('/me', { signal })
}

export function logout(csrfToken: string) {
  return request<void>('/auth/logout', {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrfToken },
  })
}

export function authErrorMessage(error: unknown) {
  return error instanceof AuthApiError
    ? error.message
    : 'Koneksi ke server gagal. Coba lagi.'
}
