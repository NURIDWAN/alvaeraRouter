import { action, request } from '@/lib/api'

export type Wallet = {
  currency: 'IDR'
  balance_microidr: string
  reserved_microidr: string
  available_microidr: string
}

export type PaymentConfig = {
  mode: 'disabled' | 'sandbox' | 'stub'
  minimum_idr: string
  maximum_idr: string
}

export type Topup = {
  id: string
  amount_idr: string
  status: 'creating' | 'create_unknown' | 'pending' | 'completed' | 'failed' | 'expired'
  checkout_url: string | null
  created_at: string
}

export type Transaction = {
  id: string
  kind: 'topup_credit' | 'ai_debit'
  delta_microidr: string
  balance_after_microidr: string
  topup_id: string | null
  usage_id: string | null
  created_at: string
}

export async function walletOverview(signal?: AbortSignal) {
  const [balance, config, topups, transactions] = await Promise.all([
    request<Wallet>('/wallet', { signal }),
    request<PaymentConfig>('/payment-config', { signal }),
    request<Topup[]>('/topups', { signal }),
    request<Transaction[]>('/wallet/transactions', { signal }),
  ])
  return { balance: balance.data, config: config.data, topups, transactions }
}

export function topupPage(cursor: string) {
  return request<Topup[]>(`/topups?cursor=${encodeURIComponent(cursor)}`)
}

export function transactionPage(cursor: string) {
  return request<Transaction[]>(`/wallet/transactions?cursor=${encodeURIComponent(cursor)}`)
}

export async function createTopup(amount: string, key: string, csrf: string) {
  const response = await request<Topup>('/topups', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
      'X-CSRF-Token': csrf,
    },
    body: JSON.stringify({ amount_idr: amount }),
  }, 22_000)
  return response.data
}

export function simulateTopup(id: string, csrf: string) {
  return action(`/topups/${id}/simulate`, {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrf },
  })
}
