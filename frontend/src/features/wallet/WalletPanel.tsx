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
    const controller = new AbortController()
    void walletOverview(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setView(data)
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause))
      })
    return () => controller.abort()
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
    <section className="space-y-6" aria-labelledby="wallet-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="wallet-heading" className="text-2xl font-semibold tracking-tight">Wallet</h2>
        <Button disabled={busy} onClick={() => run(async () => setView(await walletOverview()))}>
          Segarkan saldo dan status
        </Button>
      </div>
      {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {!view && !error && <p role="status" className="text-sm text-slate-600">Memuat wallet…</p>}

      {view && (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-xl bg-slate-900 p-6 text-white">
              <p className="text-sm text-slate-200">Saldo tersedia</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight">{microRupiah(view.balance.available_microidr)}</p>
              <p className="mt-3 text-sm text-slate-200">
                Total {microRupiah(view.balance.balance_microidr)} · Ditahan {microRupiah(view.balance.reserved_microidr)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-6">
              <h3 className="text-lg font-semibold">Top up</h3>
              {view.config.mode === 'disabled' ? (
                <p className="mt-2 text-sm text-slate-600">Pembayaran belum diaktifkan.</p>
              ) : (
                <form className="mt-3 space-y-3" onSubmit={submit}>
                  <p className="text-sm text-slate-600">
                    {view.config.mode === 'stub' ? 'Simulasi lokal' : 'QRIS SumoPod Sandbox'}
                  </p>
                  <label className="block text-sm font-medium" htmlFor="topup-amount">Nominal rupiah</label>
                  <input id="topup-amount" inputMode="numeric" value={amount} required disabled={busy}
                    autoComplete="off" onChange={(event) => setAmount(event.target.value)} aria-describedby="topup-bounds"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2" />
                  <p id="topup-bounds" className="text-sm text-slate-600">
                    {rupiah(view.config.minimum_idr)}–{rupiah(view.config.maximum_idr)}
                  </p>
                  <Button type="submit" disabled={busy}>Buat top up</Button>
                </form>
              )}
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 p-5" aria-labelledby="payments-heading">
            <h3 id="payments-heading" className="text-lg font-semibold">Riwayat top up</h3>
            {view.topups.data.length === 0 ? <p className="mt-3 text-sm text-slate-600">Belum ada top up.</p> : (
              <div className="mt-3 divide-y divide-slate-200">
                {view.topups.data.map((order) => (
                  <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="text-sm">
                      <p className="font-medium">{rupiah(order.amount_idr)} · {statusLabel[order.status]}</p>
                      <p className="mt-1 text-slate-600">{dates.format(new Date(order.created_at))}</p>
                      <p className="mt-1 break-all font-mono text-xs text-slate-600">{order.id}</p>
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
            {view.topups.next_cursor && <Button className="mt-3" disabled={busy} onClick={() => more('topups')}>Muat top up lain</Button>}
          </section>

          <section className="rounded-xl border border-slate-200 p-5" aria-labelledby="ledger-heading">
            <h3 id="ledger-heading" className="text-lg font-semibold">Transaksi saldo</h3>
            {view.transactions.data.length === 0 ? <p className="mt-3 text-sm text-slate-600">Belum ada transaksi saldo.</p> : (
              <div className="mt-3 divide-y divide-slate-200">
                {view.transactions.data.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{entry.kind === 'topup_credit' ? 'Top up' : 'Pemakaian AI'}</p>
                      <p className="mt-1 text-slate-600">{dates.format(new Date(entry.created_at))}</p>
                      {entry.topup_id && <p className="mt-1 break-all font-mono text-xs text-slate-600">{entry.topup_id}</p>}
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{BigInt(entry.delta_microidr) > 0n ? '+' : ''}{microRupiah(entry.delta_microidr)}</p>
                      <p className="mt-1 text-slate-600">Saldo {microRupiah(entry.balance_after_microidr)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {view.transactions.next_cursor && <Button className="mt-3" disabled={busy} onClick={() => more('transactions')}>Muat transaksi lain</Button>}
          </section>
        </>
      )}
    </section>
  )
}
