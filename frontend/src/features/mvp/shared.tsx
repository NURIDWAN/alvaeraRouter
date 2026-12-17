import { useCallback, useEffect, useState } from 'react'
import { cardClass } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { apiErrorMessage, request } from '@/lib/api'

export const fieldClass = 'mt-1.5 min-h-10 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm'
export const sectionClass = cardClass + ' space-y-4 p-4 sm:p-5'
export const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
const digits = new Intl.NumberFormat('id-ID')

export function idr(value: string) {
  const amount = BigInt(value)
  const absolute = amount < 0n ? -amount : amount
  const fraction = (absolute % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return `${amount < 0n ? '−' : ''}Rp${digits.format(absolute / 1_000_000n)}${fraction ? ',' + fraction : ''}`
}

export function writeOptions(csrf: string, method: string, body?: unknown, key?: string): RequestInit {
  return {
    method,
    headers: {
      'X-CSRF-Token': csrf,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }
}

export function useResource<T>(path: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    void request<T>(path, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result.data)
        setError('')
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause))
      })
    return () => controller.abort()
  }, [path, revision])
  return { data, error, refresh }
}

export function usePaged<T>(path: string) {
  const [page, setPage] = useState<{ data: T[]; next_cursor?: string | null }>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    void request<T[]>(path, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setPage(result)
        setError('')
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause))
      })
    return () => controller.abort()
  }, [path, revision])
  async function more() {
    if (!page?.next_cursor || loading) return
    setLoading(true)
    try {
      const next = await request<T[]>(`${path}?cursor=${encodeURIComponent(page.next_cursor)}`)
      setPage((current) => current === page ? { ...next, data: [...page.data, ...next.data] } : current)
      setError('')
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setLoading(false)
    }
  }
  return { data: page?.data, error, refresh, more, hasMore: Boolean(page?.next_cursor), loading }
}

export function ListingStatus({ error, count, empty }: { error: string; count?: number; empty: string }) {
  if (error) return <p className="text-sm text-destructive" role="alert">{error}</p>
  if (count === undefined) return <p role="status">Loading…</p>
  if (count === 0) return <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return null
}

export function More({ resource }: { resource: { hasMore: boolean; more: () => Promise<void>; loading: boolean } }) {
  return resource.hasMore ? (
    <Button variant="outline" type="button" disabled={resource.loading} onClick={() => void resource.more()}>Load more</Button>
  ) : null
}
