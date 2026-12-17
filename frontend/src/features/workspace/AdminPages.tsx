import { useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DataTable, DialogButton, downloadCsv, LinkButton, Metrics, PageHeading, Status } from '@/components/gateway/Surface'
import { ProviderList } from '@/components/gateway/ProviderList'
import { UsageChart } from '@/components/gateway/UsageChart'
import { Admin } from '@/features/mvp/Admin'
import { adminPreview } from './adminPreview'

const sampleTraffic = [34, 48, 54, 45, 62, 65, 42, 58, 64, 75, 62, 72, 70, 83, 73, 56, 87, 81, 67, 73, 65]
const warningStatuses = ['Degraded', 'Draft', 'Invited', 'Pending', 'Review']

function AdminPreview({ path }: { path: string }) {
  const [notice, setNotice] = useState('')
  const page = adminPreview[path]
  const showChart = path === '/admin' || path === '/admin/monitoring'
  const settings = path === '/admin/settings'
  const action = path === '/admin/transactions' ? <Button onClick={() => downloadCsv('sample-transactions.csv', page.columns, page.rows)}>Export CSV</Button>
    : settings ? <Button form="platform-settings" type="submit">Save changes</Button>
      : <DialogButton label={page.action}><p>These are sample records. A connected management service is required to {page.action.toLowerCase()}.</p>
        {(showChart || path === '/admin/containers') && <DataTable title={showChart ? 'Sample signals' : 'Sample workloads'} columns={[{ label: page.columns[0] }, { label: page.columns[3] }]}
          rows={page.rows.map((row) => ({ id: row[0], cells: [row[0], row[3]] }))} />}
      </DialogButton>
  return <>
    <PageHeading eyebrow={`Admin / ${path === '/admin' ? 'Platform overview' : path.slice(7)} · Sample data`} title={page.title} description={page.description} action={action} focus />
    {page.metrics.length > 0 && <Metrics items={page.metrics} />}
    {showChart && <div className={'workspace-chart-grid ' + (path === '/admin' ? 'overview-chart' : '')}>
      <UsageChart title="Gateway traffic · last 24 hours" buckets={sampleTraffic.map((value, index) => ({ label: `${index}:00`, input: value * 100, output: value * 24 }))}
        metrics={[{ label: 'Requests', value: '42.8M' }, { label: 'Tokens', value: '93.4B' }, { label: 'Spend', value: '$18,420' }]} />
      <Card className="usage-breakdown"><p className="eyebrow">Last 24 hours</p><h2>Usage breakdown</h2><dl>
        <div><dt>Input tokens</dt><dd>76%</dd></div><div><dt>Output tokens</dt><dd>24%</dd></div><div><dt>Cached input</dt><dd>28.6%</dd></div>
      </dl></Card>
    </div>}
    {path === '/admin/routing' && <ProviderList title="Provider priority" providers={[
      { name: 'DeepSeek', status: 'Operational', tone: 'success', primary: true },
      { name: 'Anthropic', status: 'Operational', tone: 'success' },
      { name: 'OpenAI', status: 'Degraded', tone: 'warning' },
    ]} />}
    {settings && <Card className="form-stack"><h2>Platform preferences</h2>
      <form id="platform-settings" className="settings-fields" onSubmit={(event) => { event.preventDefault(); setNotice('Preview changes applied for this visit.') }}>
        <label className="parameter-field"><span>Platform name</span><input name="platform" defaultValue="AlvaeraRouter" required maxLength={100} /></label>
        <label className="parameter-field"><span>Support email</span><input name="support" type="email" defaultValue="support@example.com" required /></label>
      </form>
    </Card>}
    <DataTable title={settings ? 'Preferences' : showChart ? 'Breakdown' : 'Recent records'} filter columns={page.columns.map((label, index) => ({ label, secondary: index === 1 || index === 2 }))}
      rows={page.rows.map((row) => ({ id: row[0], search: row.join(' '), cells: row.map((value, index) => index === 3
        ? <Status tone={warningStatuses.includes(value) ? 'warning' : 'success'}>{value}</Status> : value) }))} />
    {notice && <p className="gateway-notice" role="status"><CircleCheck size={18} className="text-success" aria-hidden />{notice}</p>}
  </>
}

export function AdminPages({ path, csrf }: { path: string; csrf: string }) {
  if (path === '/admin/models' || path === '/admin/providers') return <Admin view={path === '/admin/models' ? 'models' : 'providers'} csrf={csrf} />
  if (Object.hasOwn(adminPreview, path)) return <AdminPreview path={path} />
  return <><PageHeading eyebrow="Admin" title="Page unavailable" focus /><LinkButton to="/admin">Back to platform overview</LinkButton></>
}
