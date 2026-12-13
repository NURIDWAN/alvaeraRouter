import { RefreshCw } from 'lucide-react'
import { cardClass } from '@/components/ui/card'
import { Table, TableCell, TableHead } from '@/components/ui/table'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import type { Session } from '@/features/auth/api'
import { apiErrorMessage } from '@/lib/api'
import {
  createTopup,
  simulateTopup,
  topupPage,
  transactionPage,
  walletOverview,
  type Topup,
} from './api'

const numbers = new Intl.NumberFormat('id-ID')
const dates = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
const statusLabel: Record<Topup['status'], string> = {
  creating: 'Sedang dibuat',
  create_unknown: 'Menunggu konfirmasi',
  pending: 'Menunggu pembayaran',
  completed: 'Berhasil',
  failed: 'Gagal',
  expired: 'Kedaluwarsa',
}

function rupiah(amount: string) {
  return `Rp${numbers.format(BigInt(amount))}`
}

function microRupiah(amount: string) {
  const value = BigInt(amount)
  const absolute = value < 0n ? -value : value
  // Format sebagai integer untuk menjaga presisi ledger sampai mikro-IDR.
  const fraction = (absolute % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return `${value < 0n ? '−' : ''}${rupiah((absolute / 1_000_000n).toString())}${fraction ? ',' + fraction : ''}`
}

type Overview = Awaited<ReturnType<typeof walletOverview>>
type Attempt = { amount: string; key: string }

export function WalletPanel({ session }: { session: Session }) {
  const [view, setView] = useState<Overview | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const lastAttempt = useRef<Attempt | null>(null)
  const storageKey = `alvaera-topup:${session.id}`

  useEffect(() => {
    let controller: AbortController | undefined
    function refresh() {
      if (document.visibilityState !== 'visible') return
      controller?.abort()
      const current = new AbortController()
      controller = current
      void walletOverview(current.signal)
        .then((data) => {
          if (!current.signal.aborted) setView(data)
        })
        .catch((cause) => {
          if (!current.signal.aborted) setError(apiErrorMessage(cause))
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller?.abort()
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  function retryKey(amountIDR: string) {
    let previous = lastAttempt.current
    try {
      const saved = sessionStorage.getItem(storageKey)
      if (!previous && saved) previous = JSON.parse(saved)
    } catch {
      // Tetap deduplikasi di tab aktif jika penyimpanan browser ditolak.
    }
    const attempt = previous?.amount === amountIDR ? previous : { amount: amountIDR, key: crypto.randomUUID() }
    lastAttempt.current = attempt
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(attempt))
    } catch {
      // Fallback ke memori berlaku sampai halaman dimuat ulang.
    }
    return attempt.key
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!view || busy) return
    if (!/^[1-9][0-9]{0,12}$/.test(amount) || BigInt(amount) < BigInt(view.config.minimum_idr) ||
        BigInt(amount) > BigInt(view.config.maximum_idr)) {
      setError(`Masukkan nominal antara ${rupiah(view.config.minimum_idr)} dan ${rupiah(view.config.maximum_idr)}.`)
      return
    }
    await run(async () => {
      const order = await createTopup(amount, retryKey(amount), session.csrf_token)
      lastAttempt.current = null
      try {
        sessionStorage.removeItem(storageKey)
      } catch {
        // Order sudah tercatat di server.
      }
      setAmount('')
      setNotice(order.status === 'create_unknown'
        ? 'Status pembayaran belum pasti. Cek riwayat sebelum membuat order baru.'
        : 'Order top up sudah tercatat.')
      setView(await walletOverview())
    })
  }

  async function more(kind: 'topups' | 'transactions') {
    if (!view) return
    const cursor = view[kind].next_cursor
    if (!cursor) return
    await run(async () => {
      if (kind === 'topups') {
        const page = await topupPage(cursor)
        setView({ ...view, topups: { data: [...view.topups.data, ...page.data], next_cursor: page.next_cursor } })
      } else {
        const page = await transactionPage(cursor)
        setView({ ...view, transactions: { data: [...view.transactions.data, ...page.data], next_cursor: page.next_cursor } })
      }
    })
  }

  return (
    <section className="space-y-5" aria-labelledby="wallet-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="wallet-heading" className="sr-only">Saldo dan transaksi wallet</h2>
        <Button variant="outline" disabled={busy} onClick={() => run(async () => setView(await walletOverview()))}>
          <RefreshCw size={16} aria-hidden="true" />
          Segarkan saldo dan status
        </Button>
      </div>
      {notice && <p role="status" className="text-sm text-success">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!view && !error && <p role="status" className="text-sm text-muted-foreground">Memuat wallet…</p>}

      {view && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="balance-overview min-w-0 rounded-xl border p-6">
              <p className="text-sm text-blue-100">Saldo tersedia</p>
              <p className="mt-2 wrap-anywhere text-3xl font-semibold tracking-tight tabular-nums">{microRupiah(view.balance.available_microidr)}</p>
              <p className="mt-3 text-sm text-blue-100">
                Total {microRupiah(view.balance.balance_microidr)} · Ditahan {microRupiah(view.balance.reserved_microidr)}
              </p>
            </div>
            <div className={cardClass + ' p-5 sm:p-6'}>
              <h3 className="text-lg font-semibold">Top up</h3>
              {view.config.mode === 'disabled' ? (
                <p className="mt-2 text-sm text-muted-foreground">Pembayaran belum diaktifkan.</p>
              ) : (
                <form className="mt-3 space-y-3" onSubmit={submit}>
                  <p className="text-sm text-muted-foreground">
                    {view.config.mode === 'stub' ? 'Simulasi lokal' : 'QRIS SumoPod Sandbox'}
                  </p>
                  <label className="block text-sm font-medium" htmlFor="topup-amount">Nominal rupiah</label>
                  <input id="topup-amount" inputMode="numeric" value={amount} required disabled={busy}
                    autoComplete="off" onChange={(event) => setAmount(event.target.value)} aria-describedby="topup-bounds"
                    className="min-h-10 w-full rounded-lg border border-border bg-card px-3 py-2" />
                  <p id="topup-bounds" className="text-sm text-muted-foreground">
                    {rupiah(view.config.minimum_idr)}–{rupiah(view.config.maximum_idr)}
                  </p>
                  <Button type="submit" disabled={busy}>Buat top up</Button>
                </form>
              )}
            </div>
          </div>

          <section className={cardClass + ' p-4 sm:p-5'} aria-labelledby="payments-heading">
            <h3 id="payments-heading" className="text-lg font-semibold">Riwayat top up</h3>
            {view.topups.data.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Belum ada top up.</p> : (
              <div className="mt-3 divide-y divide-border">
                {view.topups.data.map((order) => (
                  <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="text-sm">
                      <p className="font-medium">{rupiah(order.amount_idr)} · {statusLabel[order.status]}</p>
                      <p className="mt-1 text-muted-foreground">{dates.format(new Date(order.created_at))}</p>
                      <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{order.id}</p>
                    </div>
                    {order.status === 'pending' && view.config.mode === 'stub' && (
                      <Button disabled={busy} onClick={() => run(async () => {
                        await simulateTopup(order.id, session.csrf_token)
                        setView(await walletOverview())
                        setNotice('Pembayaran simulasi selesai.')
                      })}>Simulasikan pembayaran</Button>
                    )}
                    {order.status === 'pending' && view.config.mode === 'sandbox' && order.checkout_url && (
                      <a className="text-sm font-medium underline underline-offset-4" href={order.checkout_url}
                        target="_blank" rel="noreferrer">Buka checkout</a>
                    )}
                  </div>
                ))}
              </div>
            )}
            {view.topups.next_cursor && <Button className="mt-3" variant="outline" disabled={busy} onClick={() => more('topups')}>Muat top up lain</Button>}
          </section>

          <section className={cardClass + ' p-4 sm:p-5'} aria-labelledby="ledger-heading">
            <h3 id="ledger-heading" className="text-lg font-semibold">Transaksi saldo</h3>
            {view.transactions.data.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Belum ada transaksi saldo.</p> : (
              <div className="mt-3">
                <Table aria-labelledby="ledger-heading">
                  <thead>
                    <tr>
                      <TableHead>Transaksi</TableHead>
                      <TableHead>Waktu</TableHead>
                      <TableHead className="text-right">Perubahan</TableHead>
                      <TableHead className="text-right">Saldo</TableHead>
                    </tr>
                  </thead>
                  <tbody>
                    {view.transactions.data.map((entry) => (
                      <tr key={entry.id}>
                        <TableCell className="whitespace-nowrap">
                          <p className="font-medium">{entry.kind === 'topup_credit' ? 'Top up' : 'Pemakaian AI'}</p>
                          {(entry.topup_id || entry.usage_id) && <p className="mt-1 font-mono text-xs text-muted-foreground">{entry.topup_id ?? entry.usage_id}</p>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{dates.format(new Date(entry.created_at))}</TableCell>
                        <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">{BigInt(entry.delta_microidr) > 0n ? '+' : ''}{microRupiah(entry.delta_microidr)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">{microRupiah(entry.balance_after_microidr)}</TableCell>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
            {view.transactions.next_cursor && <Button className="mt-3" variant="outline" disabled={busy} onClick={() => more('transactions')}>Muat transaksi lain</Button>}
          </section>
        </>
      )}
    </section>
  )
}
