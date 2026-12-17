import { RefreshCw } from 'lucide-react'
import { DataTable, DialogButton, Metrics, PageHeading, Status } from '@/components/gateway/Surface'
import { cardClass } from '@/components/ui/card'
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
  creating: 'Creating',
  create_unknown: 'Awaiting confirmation',
  pending: 'Awaiting payment',
  completed: 'Completed',
  failed: 'Failed',
  expired: 'Expired',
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
    const dialog = event.currentTarget.closest('dialog')
    if (!view || busy) return
    if (!/^[1-9][0-9]{0,12}$/.test(amount) || BigInt(amount) < BigInt(view.config.minimum_idr) ||
        BigInt(amount) > BigInt(view.config.maximum_idr)) {
      setError(`Enter an amount from ${rupiah(view.config.minimum_idr)} to ${rupiah(view.config.maximum_idr)}.`)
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
        ? 'Payment status is pending confirmation. Check the order history before creating another order.'
        : 'Top-up order created.')
      dialog?.close()
      if (view.config.mode === 'sandbox' && order.status === 'pending' && order.checkout_url) {
        window.location.assign(order.checkout_url)
        return
      }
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

  const enabled = view && view.config.mode !== 'disabled'
  const methods = view?.config.mode === 'stub' ? 'Local payment simulation' : 'SumoPod QRIS sandbox'
  return (
    <>
      <PageHeading eyebrow="Workspace / Credits" title="Credits & top up" description="Manage prepaid inference credits and review wallet activity." focus
        action={enabled ? <DialogButton label="Add credits" title="Create a top-up order" onOpen={() => setError('')}>
          <form className="form-stack" onSubmit={submit}>
            <p className="text-sm text-muted-foreground">{methods}</p>
            <label className="auth-field" htmlFor="topup-amount">Amount in IDR
              <input id="topup-amount" inputMode="numeric" value={amount} required disabled={busy}
                autoComplete="off" onChange={(event) => setAmount(event.target.value)} aria-describedby="topup-bounds" className="gateway-control" />
            </label>
            <p id="topup-bounds" className="text-sm text-muted-foreground">{rupiah(view.config.minimum_idr)}–{rupiah(view.config.maximum_idr)}</p>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <div><Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create top up'}</Button></div>
          </form>
        </DialogButton> : <Button disabled>Add credits</Button>} />
      <Metrics items={[
        { label: 'Available', value: view ? microRupiah(view.balance.available_microidr) : '–', detail: 'Wallet' },
        { label: 'Total balance', value: view ? microRupiah(view.balance.balance_microidr) : '–', detail: 'Wallet' },
        { label: 'Reserved', value: view ? microRupiah(view.balance.reserved_microidr) : '–', detail: 'Pending inference' },
      ]} />
      {notice && <p role="status" className="gateway-notice text-success">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!view && !error && <p role="status" className="text-sm text-muted-foreground">Loading wallet…</p>}

      {view && <>
        <section className={cardClass + ' form-stack p-4'}>
          <h2 className="text-lg font-semibold">Choose an amount</h2>
          {enabled && <div className="credit-presets">
            {['10000', '25000', '50000', '100000'].filter((preset) => BigInt(preset) >= BigInt(view.config.minimum_idr) && BigInt(preset) <= BigInt(view.config.maximum_idr)).map((preset) => (
              <Button key={preset} variant={amount === preset ? 'primary' : 'outline'} aria-pressed={amount === preset} disabled={busy} onClick={() => setAmount(preset)}>{rupiah(preset)}</Button>
            ))}
          </div>}
          <p className="text-sm text-muted-foreground">{enabled ? methods : 'Top-up payments are currently unavailable.'}</p>
        </section>

        <DataTable title="Recent records" filter columns={[
          { label: 'Activity' }, { label: 'Date', secondary: true }, { label: 'Amount', secondary: true },
          { label: 'Balance', secondary: true }, { label: 'Status' },
        ]} rows={view.transactions.data.map((entry) => ({
          id: entry.id, search: [entry.kind === 'topup_credit' ? 'Top up' : 'Inference usage', entry.topup_id, entry.usage_id, 'completed'].join(' '),
          cells: [<span title={entry.topup_id ?? entry.usage_id ?? undefined}>{entry.kind === 'topup_credit' ? 'Top up' : 'Inference usage'}</span>,
            dates.format(new Date(entry.created_at)), microRupiah(entry.delta_microidr), microRupiah(entry.balance_after_microidr), <Status>Completed</Status>],
        }))} />
        {view.transactions.next_cursor && <div><Button variant="outline" disabled={busy} onClick={() => more('transactions')}>Load more transactions</Button></div>}

        <details className="gateway-panel overview-details" open={view.topups.data.some((order) => ['pending', 'creating', 'create_unknown'].includes(order.status)) || undefined}>
          <summary>Top-up orders</summary>
          <DataTable title="Top-up orders" compact columns={[
            { label: 'Amount' }, { label: 'Date', secondary: true }, { label: 'Status' }, { label: 'Actions' },
          ]} rows={view.topups.data.map((order) => ({
            id: order.id, cells: [<span title={order.id}>{rupiah(order.amount_idr)}</span>, dates.format(new Date(order.created_at)),
              <Status tone={order.status === 'completed' ? 'success' : order.status === 'failed' ? 'error' : 'warning'}>{statusLabel[order.status]}</Status>,
              order.status === 'pending' && view.config.mode === 'stub'
                ? <Button disabled={busy} onClick={() => run(async () => {
                  await simulateTopup(order.id, session.csrf_token)
                  setView(await walletOverview())
                  setNotice('Simulated payment completed.')
                })}>Simulate payment</Button>
                : order.status === 'pending' && view.config.mode === 'sandbox' && order.checkout_url
                  ? <a className="text-sm font-medium underline underline-offset-4" href={order.checkout_url} target="_blank" rel="noreferrer">Open checkout</a>
                  : '–'],
          }))} />
          {view.topups.next_cursor && <Button variant="outline" disabled={busy} onClick={() => more('topups')}>Load more orders</Button>}
        </details>
      </>}
      <div><Button variant="outline" disabled={busy} onClick={() => run(async () => setView(await walletOverview()))}>
        <RefreshCw size={16} aria-hidden="true" /> Refresh balance and status
      </Button></div>
    </>
  )
}
