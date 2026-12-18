import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DataTable, LinkButton, Metrics, PageHeading } from '@/components/gateway/Surface'
import { UsageChart } from '@/components/gateway/UsageChart'
import type { Transaction, Wallet } from '@/features/wallet/api'
import { byModel, chartDays, digits, type Usage, type UsageSummary } from '@/features/workspace/usage'
import { dateTime, idr, ListingStatus, More, usePaged, useResource } from './shared'

export type Summary = {
  wallet: Wallet
  containers: { state: string; count: number }[]
  usage_7d: UsageSummary
  recent_transactions: Transaction[]
}

export function Overview() {
  const summary = useResource<Summary>('/dashboard')
  const usage = usePaged<Usage>('/usage')
  const metrics = summary.data?.usage_7d
  const items = [
    { label: 'Requests', value: metrics ? digits.format(metrics.requests) : '–', detail: 'Last 7 days' },
    { label: 'Tokens', value: metrics ? digits.format(metrics.input_tokens + metrics.output_tokens) : '–', detail: 'Last 7 days' },
    { label: 'Spend', value: metrics ? idr(metrics.cost_microidr) : '–', detail: 'This period' },
  ]
  return <>
    <PageHeading eyebrow="Workspace / Overview" title="Workspace at a glance" description="Inspect traffic, usage, and credit across your gateway." action={<LinkButton to="/workspace/usage">View usage</LinkButton>} focus />
    <Metrics items={items} />
    {summary.error && <div className="gateway-notice"><p role="alert">{summary.error}</p><Button variant="outline" onClick={summary.refresh}>Retry</Button></div>}
    <div className="workspace-chart-grid overview-chart">
      <UsageChart title="Usage · last 7 days" metrics={items} buckets={chartDays(usage.data ?? [])} />
      <Card className="usage-breakdown"><p className="eyebrow">Last 7 days</p><h2>Usage breakdown</h2>
        <dl><div><dt>Input tokens</dt><dd>{metrics ? digits.format(metrics.input_tokens) : '–'}</dd></div>
          <div><dt>Output tokens</dt><dd>{metrics ? digits.format(metrics.output_tokens) : '–'}</dd></div>
          <div><dt>Total credits</dt><dd>{summary.data ? idr(summary.data.wallet.balance_microidr) : '–'}</dd></div>
          <div><dt>Available credits</dt><dd>{summary.data ? idr(summary.data.wallet.available_microidr) : '–'}</dd></div></dl>
      </Card>
    </div>
    <ListingStatus error={usage.error} count={usage.data ? 1 : undefined} empty="" />
    {usage.data && <DataTable title="Breakdown" columns={[{ label: 'Model' }, { label: 'Requests', secondary: true }, { label: 'Spend' }]}
      rows={byModel(usage.data).map((item) => ({ id: item.model, cells: [item.model, digits.format(item.requests), idr(item.cost.toString())] }))} filter />}
    <More resource={usage} />
    {summary.data && <details className="gateway-panel overview-details">
      <summary>Account activity and shortcuts</summary>
      <div className="button-row"><LinkButton to="/workspace/credits" outline>Credits</LinkButton><LinkButton to="/workspace/keys" outline>API keys</LinkButton><LinkButton to="/workspace/containers" outline>Containers</LinkButton></div>
      <DataTable title="Recent transactions" columns={[{ label: 'Transaction' }, { label: 'Date', secondary: true }, { label: 'Amount' }]}
        rows={summary.data.recent_transactions.map((row) => ({ id: row.id, cells: [row.kind === 'topup_credit' ? 'Top up' : 'Inference usage', dateTime.format(new Date(row.created_at)), idr(row.delta_microidr)] }))} />
      <p className="text-muted-foreground text-sm">{summary.data.containers.find((row) => row.state === 'running')?.count ?? 0} running containers</p>
    </details>}
  </>
}
