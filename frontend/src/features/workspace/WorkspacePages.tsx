import { useState } from 'react'
import { CircleAlert, CircleCheck, Inbox, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DataTable, downloadCsv, LinkButton, Metrics, PageHeading, Status } from '@/components/gateway/Surface'
import { UsageChart } from '@/components/gateway/UsageChart'
import type { Session } from '@/features/auth/api'
import { AI } from '@/features/mvp/AI'
import { Containers } from '@/features/mvp/Containers'
import { Overview, type Summary } from '@/features/mvp/Overview'
import Roadmap from '@/features/mvp/Roadmap'
import { dateTime, idr, ListingStatus, More, usePaged, useResource } from '@/features/mvp/shared'
import { customerPath } from '@/components/layout/DashboardLayout'
import type { Theme } from '@/components/layout/SiteChrome'
import { WalletPanel } from '@/features/wallet/WalletPanel'
import type { Transaction } from '@/features/wallet/api'
import { navigate } from '@/lib/routes'
import { byModel, chartDays, digits, usageStatus, type Usage } from './usage'

function UsagePage() {
  const usage = usePaged<Usage>('/usage')
  const summary = useResource<Summary>('/dashboard')
  const totals = summary.data?.usage_7d
  const exportRows = () => downloadCsv('alvaera-token-usage.csv', ['Model', 'Input tokens', 'Output tokens', 'Cost (micro-IDR)', 'UTC timestamp'],
    (usage.data ?? []).map((row) => [row.model, row.input_tokens, row.output_tokens, row.cost_microidr, row.created_at]))
  return <>
    <PageHeading eyebrow="Workspace / Token usage" title="Token usage" description="Track input and output tokens by model." focus
      action={<Button disabled={!usage.data?.length} onClick={exportRows}>Export CSV</Button>} />
    <Metrics items={[
      { label: 'Input tokens', value: totals ? digits.format(totals.input_tokens) : '–', detail: 'Last 7 days' },
      { label: 'Output tokens', value: totals ? digits.format(totals.output_tokens) : '–', detail: 'Last 7 days' },
      { label: 'Cache hit rate', value: '–', detail: 'Unreported' },
    ]} />
    {summary.error && <div className="gateway-notice"><p role="alert">{summary.error}</p><Button variant="outline" onClick={summary.refresh}>Retry summary</Button></div>}
    <div className="workspace-chart-grid">
      <UsageChart title="Token usage · last 7 days" buckets={chartDays(usage.data ?? [])} metrics={[
        { label: 'Requests', value: totals ? digits.format(totals.requests) : '–' },
        { label: 'Tokens', value: totals ? digits.format(totals.input_tokens + totals.output_tokens) : '–' },
        { label: 'Spend', value: totals ? idr(totals.cost_microidr) : '–' },
      ]} />
      <Card className="usage-breakdown"><p className="eyebrow">Last 7 days</p><h2>Usage breakdown</h2>
        <dl><div><dt>Input tokens</dt><dd>{totals ? digits.format(totals.input_tokens) : '–'}</dd></div>
          <div><dt>Output tokens</dt><dd>{totals ? digits.format(totals.output_tokens) : '–'}</dd></div>
          <div><dt>Cached input</dt><dd>–</dd></div></dl>
      </Card>
    </div>
    <ListingStatus error={usage.error} count={usage.data ? 1 : undefined} empty="" />
    {usage.error && <Button variant="outline" onClick={usage.refresh}>Retry records</Button>}
    {usage.data && <DataTable title="Breakdown" columns={[
      { label: 'Model' }, { label: 'Input', secondary: true }, { label: 'Output', secondary: true }, { label: 'Spend' },
    ]} rows={byModel(usage.data).map((row) => ({ id: row.model, cells: [row.model, digits.format(row.input), digits.format(row.output), idr(row.cost.toString())] }))} filter />}
    <More resource={usage} />
    {usage.hasMore && <p className="text-sm text-muted-foreground">Breakdown, chart, and CSV use the records loaded so far.</p>}
  </>
}

function RequestActivity() {
  const usage = usePaged<Usage>('/usage')
  const [status, setStatus] = useState('')
  const rows = (usage.data ?? []).filter((row) => !status || row.status === status)
  const completed = usage.data?.filter((row) => ['succeeded', 'failed'].includes(row.status)) ?? []
  const success = completed.filter((row) => row.status === 'succeeded').length
  const limit = usage.data?.filter((row) => row.error_code?.includes('rate_limit')).length ?? 0
  return <>
    <PageHeading eyebrow="Workspace / Request logs" title="Request activity" description="Filter recent inference calls by model, result, or request ID." focus
      action={<Button disabled={!rows.length} onClick={() => downloadCsv('alvaera-request-activity.csv', ['ID', 'Model', 'Status', 'Error', 'UTC timestamp'],
        rows.map((row) => [row.id, row.model, row.status, row.error_code, row.created_at]))}>Export logs</Button>} />
    <Metrics items={[
      { label: 'Success rate', value: completed.length ? (100 * success / completed.length).toFixed(2) + '%' : '–', detail: 'Completed records' },
      { label: 'Median latency', value: '–', detail: 'Unreported' },
      { label: 'Rate limited', value: usage.data ? limit : '–', detail: 'Loaded records' },
    ]} />
    <ListingStatus error={usage.error} count={usage.data ? 1 : undefined} empty="" />
    {usage.error && <Button variant="outline" onClick={usage.refresh}>Retry</Button>}
    {usage.data && <DataTable title="Recent requests" columns={[
      { label: 'Request ID' }, { label: 'Model', secondary: true }, { label: 'Date', secondary: true }, { label: 'Result' },
    ]} rows={rows.map((row) => ({
      id: row.id, search: [row.id, row.model, usageStatus[row.status] ?? row.status, row.error_code].join(' '),
      cells: [<code title={row.id}>{row.id.length > 16 ? row.id.slice(0, 12) + '…' : row.id}</code>, row.model,
        dateTime.format(new Date(row.created_at)), <Status tone={row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'error' : 'warning'}>{usageStatus[row.status] ?? row.status}{row.error_code && <small className="block">{row.error_code}</small>}</Status>],
    }))} filter extra={<select className="list-select" aria-label="Request status" value={status} onChange={(event) => setStatus(event.target.value)}>
      <option value="">All results</option>{Object.entries(usageStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>} />}
    <More resource={usage} />
    {limit > 0 && <p className="gateway-notice"><CircleAlert size={18} className="status-warning shrink-0" aria-hidden />Some requests reached a provider rate limit. Filter by result to review them.</p>}
    <LinkButton to="/workspace/request-states" outline>Request activity states</LinkButton>
  </>
}

function RequestStates() {
  const [message, setMessage] = useState('')
  const states = [
    { key: 'Loading', icon: LoaderCircle, title: 'Loading requests', detail: 'Fetching the latest request activity.', className: 'text-muted-foreground' },
    { key: 'Empty', icon: Inbox, title: 'No matching requests', detail: 'Try changing your filters or broadening the date range.', className: 'text-muted-foreground' },
    { key: 'Error', icon: CircleAlert, title: 'Couldn’t load requests', detail: 'The request service is unavailable. Retry when the connection is restored.', className: 'text-destructive' },
    { key: 'Success', icon: CircleCheck, title: 'Request activity is up to date', detail: '128 requests loaded for the selected period.', className: 'text-success' },
  ]
  return <>
    <PageHeading eyebrow="Workspace / Request activity" title="Request activity states" description="Examples of loading, empty, error, and success states for request activity." focus />
    <div className="state-grid">{states.map(({ key, icon: Icon, title, detail, className }, index) => <Card key={key} className="form-stack">
      <p className="eyebrow">0{index + 1} / {key}</p><Icon size={22} className={className} aria-hidden /><h2>{title}</h2><p className="text-muted-foreground">{detail}</p>
      {key === 'Loading' && <div className="loading-lines" aria-hidden><i /><i /><i /></div>}
      {key === 'Empty' && <div><Button onClick={() => setMessage('Example filters cleared.')}>Clear filters</Button></div>}
      {key === 'Error' && <div><Button variant="outline" onClick={() => setMessage('Example request retried.')}>Retry</Button></div>}
      {key === 'Success' && <p className="gateway-notice mono-label">req_8f2a <span className="ml-auto text-success">200 OK · 425 ms</span></p>}
    </Card>)}</div>
    {message && <p className="gateway-notice" role="status">{message}</p>}
  </>
}

function Billing() {
  const ledger = usePaged<Transaction>('/wallet/transactions')
  const credit = ledger.data?.reduce((sum, row) => row.kind === 'topup_credit' ? sum + BigInt(row.delta_microidr) : sum, 0n)
  const debit = ledger.data?.reduce((sum, row) => row.kind === 'ai_debit' ? sum - BigInt(row.delta_microidr) : sum, 0n)
  return <>
    <PageHeading eyebrow="Workspace / Billing" title="Billing & transactions" description="Review payments and credit adjustments in your wallet ledger." focus
      action={<Button disabled={!ledger.data?.length} onClick={() => downloadCsv('alvaera-transactions.csv', ['ID', 'Kind', 'Amount (micro-IDR)', 'Balance (micro-IDR)', 'UTC timestamp'],
        (ledger.data ?? []).map((row) => [row.id, row.kind, row.delta_microidr, row.balance_after_microidr, row.created_at]))}>Download CSV</Button>} />
    <Metrics items={[
      { label: 'Credits added', value: credit === undefined ? '–' : idr(credit.toString()), detail: 'Loaded transactions' },
      { label: 'Inference spend', value: debit === undefined ? '–' : idr(debit.toString()), detail: 'Loaded transactions' },
      { label: 'Transactions', value: ledger.data?.length ?? '–', detail: 'Loaded transactions' },
    ]} />
    <ListingStatus error={ledger.error} count={ledger.data ? 1 : undefined} empty="" />
    {ledger.error && <Button variant="outline" onClick={ledger.refresh}>Retry</Button>}
    {ledger.data && <DataTable title="Recent records" columns={[
      { label: 'Transaction' }, { label: 'Date', secondary: true }, { label: 'Amount' }, { label: 'Balance', secondary: true }, { label: 'Status' },
    ]} rows={ledger.data.map((row) => ({ id: row.id, search: row.kind + ' ' + row.id + ' posted',
      cells: [row.kind === 'topup_credit' ? 'Top up' : 'Inference usage', dateTime.format(new Date(row.created_at)),
        idr(row.delta_microidr), idr(row.balance_after_microidr), <Status>Posted</Status>],
    }))} filter />}
    <More resource={ledger} />
  </>
}

function Settings({ session, theme, onToggleTheme }: { session: Session; theme: Theme; onToggleTheme: () => void }) {
  const [preference, setPreference] = useState(theme)
  const [notice, setNotice] = useState('')
  return <>
    <PageHeading eyebrow="Workspace / Settings" title="Account settings" description="Review your profile and update your local display preference." focus
      action={<Button type="submit" form="account-preferences">Save changes</Button>} />
    <Card className="form-stack">
      <h2>Profile and preferences</h2>
      <form id="account-preferences" className="settings-fields" onSubmit={(event) => {
        event.preventDefault()
        if (preference !== theme) onToggleTheme()
        setNotice('Display preference saved on this device.')
      }}>
        <label className="parameter-field"><span>Display name</span><input value={session.name} readOnly /></label>
        <label className="parameter-field"><span>Email address</span><input type="email" value={session.email} readOnly /></label>
        <label className="parameter-field"><span>Appearance</span><select value={preference} onChange={(event) => setPreference(event.target.value as Theme)}><option value="dark">Dark</option><option value="light">Light</option></select></label>
      </form>
    </Card>
    <DataTable title="Preferences" columns={[{ label: 'Setting' }, { label: 'Status' }]} filter rows={[
      { id: 'name', cells: ['Display name', 'Managed by your account'] },
      { id: 'email', cells: ['Email address', 'Managed by your account'] },
      { id: 'theme', cells: ['Appearance', theme === 'dark' ? 'Dark' : 'Light'] },
    ]} />
    {notice && <p className="gateway-notice" role="status"><CircleCheck size={18} className="text-success" aria-hidden />{notice}</p>}
  </>
}

export function WorkspacePages({ session, path, theme, onToggleTheme }: { session: Session; path: string; theme: Theme; onToggleTheme: () => void }) {
  switch (path) {
    case '/workspace': return <Overview />
    case '/workspace/keys': return <AI csrf={session.csrf_token} />
    case '/workspace/usage': return <UsagePage />
    case '/workspace/activity': return <RequestActivity />
    case '/workspace/request-states': return <RequestStates />
    case '/workspace/billing': return <Billing />
    case '/workspace/credits': return <WalletPanel session={session} />
    case '/workspace/settings': return <Settings session={session} theme={theme} onToggleTheme={onToggleTheme} />
    case '/workspace/containers': return <><PageHeading eyebrow="Workspace / Containers" title="Containers" description="Deploy workloads from configured templates and review their status." focus /><Containers csrf={session.csrf_token} owner={session.id} /></>
    case '/workspace/roadmap': return <><PageHeading eyebrow="Workspace / Roadmap" title="Roadmap" focus /><Roadmap onNavigate={(page) => navigate(customerPath(page))} /></>
    default: return <><PageHeading eyebrow="Workspace" title="Page unavailable" focus /><LinkButton to="/workspace">Back to overview</LinkButton></>
  }
}
