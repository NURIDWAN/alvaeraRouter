import { apiURL } from './api-origin'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function send(path: string, init?: RequestInit, timeoutMs = 12_000) {
  const timeout = AbortSignal.timeout(timeoutMs)
  const response = await fetch(apiURL(`/api/v1${path}`), {
    ...init,
    credentials: 'include',
    redirect: 'error',
    cache: 'no-store',
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new ApiError(response.status, payload?.error?.message ?? 'Layanan sedang tidak tersedia.')
  }
  return response
}

export async function request<T>(path: string, init?: RequestInit, timeoutMs?: number) {
  const payload = await (await send(path, init, timeoutMs)).json() as { data: T; next_cursor?: string | null }
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Respons server tidak valid.')
  return payload
}

export async function action(path: string, init: RequestInit) {
  await send(path, init)
}

export function apiErrorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : 'Koneksi ke server gagal. Coba lagi.'
}
