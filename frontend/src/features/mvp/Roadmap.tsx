import { ArrowRight, Boxes, ChevronDown, KeyRound, QrCode } from 'lucide-react'
import type { CustomerPage } from '@/components/layout/DashboardLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const integrations = [
  {
    title: 'Checkout QRIS SumoPod',
    status: 'Sandbox',
    description: 'Top up melalui checkout QRIS dan lihat status pembayaran di Wallet.',
    pending: 'Verifikasi checkout dari aplikasi hingga webhook menambahkan saldo, termasuk saat event dikirim ulang.',
    section: 'wallet',
    action: 'Buka Wallet',
    icon: QrCode,
  },
  {
    title: 'Model dari SumoPod AI',
    status: 'Dalam verifikasi',
    description: 'Gunakan API key AlvaeraRouter untuk mengakses model teks dan melihat pemakaian serta biaya.',
    pending: 'Validasi kontrak model, batas token, dan pelaporan pemakaian sebelum mengaktifkan koneksi ke provider.',
    section: 'ai',
    action: 'Buka Akses AI',
    icon: KeyRound,
  },
  {
    title: 'Runtime Docker',
    status: 'Dalam verifikasi',
    description: 'Deploy container dari template dan kelola status serta log dari dashboard.',
    pending: 'Verifikasi host Docker dan batas sumber daya sebelum mengaktifkan runtime untuk deployment.',
    section: 'containers',
    action: 'Buka Container',
    icon: Boxes,
  },
] as const

export default function Roadmap({ onNavigate }: { onNavigate: (page: CustomerPage) => void }) {
  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
        Lihat integrasi yang sedang disiapkan dan buka fitur terkait yang tersedia di akunmu.
      </p>
      <div className="grid gap-4 min-[72rem]:grid-cols-3">
        {integrations.map(({ title, status, description, pending, section, action, icon: Icon }) => (
          <Card key={title} className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground">
                <Icon size={19} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{status}</span>
            </div>
            <div className="flex-1 space-y-2">
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{description}</p>
            </div>
            <details className="group rounded-lg border border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                Apa yang sedang disiapkan?
                <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground group-open:rotate-180" />
              </summary>
              <p className="px-3 pb-3 text-sm leading-6 text-muted-foreground">{pending}</p>
            </details>
            <Button variant="outline" className="justify-between" onClick={() => onNavigate(section)}>
              {action}<ArrowRight size={16} aria-hidden="true" />
            </Button>
          </Card>
        ))}
      </div>
    </div>
  )
}
