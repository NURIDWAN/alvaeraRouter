export type Usage = {
  id: string
  model: string
  status: string
  input_tokens: number | null
  output_tokens: number | null
  cost_microidr: string | null
  error_code: string | null
  created_at: string
}

export type UsageSummary = { requests: number; input_tokens: number; output_tokens: number; cost_microidr: string }
export const usageStatus: Record<string, string> = {
  reserved: 'Reserved', dispatched: 'In progress', succeeded: 'Succeeded', failed: 'Failed', needs_review: 'Needs review',
}
export const digits = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

export function byModel(rows: Usage[]) {
  const totals = new Map<string, { model: string; requests: number; input: number; output: number; cost: bigint }>()
  for (const row of rows) {
    const total = totals.get(row.model) ?? { model: row.model, requests: 0, input: 0, output: 0, cost: 0n }
    total.requests += 1
    total.input += row.input_tokens ?? 0
    total.output += row.output_tokens ?? 0
    total.cost += BigInt(row.cost_microidr ?? '0')
    totals.set(row.model, total)
  }
  return [...totals.values()]
}

export function chartDays(rows: Usage[]) {
  const day = 86_400_000
  const interval = day / 3
  const today = Math.floor(Date.now() / day) * day
  const start = today - 6 * day
  const buckets = Array.from({ length: 21 }, (_, index) => {
    const label = new Date(start + index * interval).toISOString().slice(0, 16).replace('T', ' ')
    return { label, input: 0, output: 0 }
  })
  for (const row of rows) {
    const index = Math.floor((Date.parse(row.created_at) - start) / interval)
    const bucket = buckets[index]
    if (bucket) {
      bucket.input += row.input_tokens ?? 0
      bucket.output += row.output_tokens ?? 0
    }
  }
  return buckets.some(({ input, output }) => input || output) ? buckets : []
}
