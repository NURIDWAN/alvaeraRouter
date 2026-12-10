export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function send(path: string, init?: RequestInit) {
  const timeout = AbortSignal.timeout(12_000)
  // Path relatif menjaga cookie dan token CSRF tetap pada origin aplikasi.
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new ApiError(response.status, payload?.error?.message ?? 'Layanan sedang tidak tersedia.')
  }
  return response
}

export async function request<T>(path: string, init?: RequestInit) {
  const payload = await (await send(path, init)).json() as { data: T; next_cursor?: string | null }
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
