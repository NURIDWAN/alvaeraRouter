import { ArrowRight, ArrowUpRight, Boxes, KeyRound, ReceiptText, RefreshCw, Wallet as WalletIcon } from 'lucide-react'
import type { CustomerPage } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableCell, TableHead } from '@/components/ui/table'
import type { Transaction, Wallet } from '@/features/wallet/api'
import { dateTime, idr, sectionClass, useResource } from './shared'

type Summary = {
  wallet: Wallet
  containers: { state: string; count: number }[]
  usage_7d: { requests: number; input_tokens: number; output_tokens: number; cost_microidr: string }
  recent_transactions: Transaction[]
}

const number = new Intl.NumberFormat('id-ID')

const shortcuts = [
  { destination: 'wallet', icon: WalletIcon, label: 'Kelola wallet', detail: 'Saldo dan riwayat transaksi' },
  { destination: 'ai', icon: KeyRound, label: 'Kelola API key', detail: 'Kunci dan pemakaian model' },
  { destination: 'containers', icon: Boxes, label: 'Kelola container', detail: 'Deployment, status, dan log' },
] as const

export function Overview({ onNavigate }: { onNavigate: (page: CustomerPage) => void }) {
  const { data, error, refresh } = useResource<Summary>('/dashboard')
  return (
    <section className="space-y-5" aria-labelledby="overview-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="overview-heading" className="text-sm font-medium text-muted-foreground">Ringkasan akun</h2>
        <Button variant="outline" onClick={refresh}><RefreshCw size={16} aria-hidden="true" />Muat ulang</Button>
      </div>
      {error && <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm text-destructive">{error}</p>}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.45fr_1fr_1fr]">
          <Card className="balance-overview flex flex-col gap-4 p-5 sm:col-span-2 sm:p-6 xl:col-span-1">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium">Saldo tersedia</h3>
              <WalletIcon size={20} aria-hidden="true" />
            </div>
            <p className="wrap-anywhere text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{idr(data.wallet.available_microidr)}</p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-blue-100">Total {idr(data.wallet.balance_microidr)}</p>
              <Button variant="ghost" className="border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                onClick={() => onNavigate('wallet')}>Buka wallet <ArrowUpRight size={16} aria-hidden="true" /></Button>
            </div>
          </Card>
          <Card className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Container</h3>
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                <Boxes size={18} aria-hidden="true" />
              </span>
            </div>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">{number.format(data.containers.reduce((total, row) => total + row.count, 0))}</p>
            <p className="mt-auto text-sm text-muted-foreground">{number.format(data.containers.find((row) => row.state === 'running')?.count ?? 0)} berjalan</p>
          </Card>
          <Card className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Request AI <span className="text-muted-foreground">· 7 hari UTC</span></h3>
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                <KeyRound size={18} aria-hidden="true" />
              </span>
            </div>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">{number.format(data.usage_7d.requests)}</p>
            <p className="mt-auto text-sm text-muted-foreground">{idr(data.usage_7d.cost_microidr)} · {number.format(data.usage_7d.input_tokens + data.usage_7d.output_tokens)} token</p>
          </Card>
        </div>
      ) : !error && (
        <div className="grid gap-4 sm:grid-cols-3" role="status">
          <span className="sr-only">Memuat ringkasan akun…</span>
          {[0, 1, 2].map((item) => (
            <Card key={item} aria-hidden="true" className="h-40 space-y-4 motion-safe:animate-pulse">
              <div className="h-3 w-24 rounded bg-muted" />
              <div className="h-8 w-32 rounded bg-muted" />
            </Card>
          ))}
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        {data && (
          <section className={sectionClass} aria-labelledby="activity-heading">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h2 id="activity-heading" className="text-lg font-semibold tracking-tight">Aktivitas saldo terbaru</h2>
              <Button variant="ghost" onClick={() => onNavigate('wallet')}>Lihat transaksi <ArrowRight size={16} aria-hidden="true" /></Button>
            </div>
            {data.recent_transactions.length === 0 ? (
              <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border px-4 py-9 text-sm text-muted-foreground">
                <ReceiptText size={22} aria-hidden="true" />
                <p>Belum ada transaksi.</p>
              </div>
            ) : (
              <Table aria-labelledby="activity-heading">
                <thead><tr><TableHead>Transaksi</TableHead><TableHead>Waktu</TableHead><TableHead className="text-right">Perubahan</TableHead></tr></thead>
                <tbody>
                  {data.recent_transactions.map((entry) => (
                    <tr key={entry.id}>
                      <TableCell className="whitespace-nowrap font-medium">{entry.kind === 'topup_credit' ? 'Top up' : 'Pemakaian AI'}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime.format(new Date(entry.created_at))}</TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">{idr(entry.delta_microidr)}</TableCell>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        )}
        <section className={sectionClass} aria-labelledby="shortcut-heading">
          <h2 id="shortcut-heading" className="text-lg font-semibold tracking-tight">Akses cepat</h2>
          <div className="grid gap-1">
            {shortcuts.map(({ destination, icon: Icon, label, detail }) => (
              <button key={destination} type="button" onClick={() => onNavigate(destination)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon size={17} aria-hidden="true" /></span>
                <span className="flex-1">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{detail}</span>
                </span>
                <ArrowRight className="shrink-0 text-muted-foreground" size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </section>
  )
}
