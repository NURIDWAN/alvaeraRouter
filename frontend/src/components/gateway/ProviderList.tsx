import { Check } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { ProviderLogo } from './ProviderLogo'
import { Status } from './Surface'

export function ProviderList({ title, providers }: {
  title: string
  providers: { name: string; status: string; tone: 'success' | 'warning' | 'neutral'; primary?: boolean }[]
}) {
  return <Card className="provider-list">
    <h2>{title}</h2>
    <ul>{providers.map(({ name, status, tone, primary }) => <li className={primary ? 'provider-current' : undefined} key={name}>
      <ProviderLogo name={name} /><span>{name}</span>
      <Status tone={tone}>● {status}</Status>
      {primary && <Check size={16} className="text-primary" aria-label="First priority" />}
    </li>)}</ul>
  </Card>
}
