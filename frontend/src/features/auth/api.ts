import { action, request } from '@/lib/api'

export type Session = {
  id: string
  name: string
  email: string
  role: 'customer' | 'admin'
  csrf_token: string
}

async function postJSON<T>(path: string, body: Record<string, string>) {
  const response = await request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.data
}

export function register(name: string, email: string, password: string) {
  return postJSON<Omit<Session, 'csrf_token'>>('/auth/register', { name, email, password })
}

export function login(email: string, password: string) {
  return postJSON<Session>('/auth/login', { email, password })
}

export async function me(signal: AbortSignal) {
  const response = await request<Session>('/me', { signal })
  return response.data
}

export function logout(csrfToken: string) {
  return action('/auth/logout', {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrfToken },
  })
}
