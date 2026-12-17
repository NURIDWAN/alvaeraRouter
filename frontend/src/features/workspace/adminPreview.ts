import type { Metric } from '@/components/gateway/Surface'

type Preview = {
  title: string
  description: string
  action: string
  metrics: Metric[]
  columns: string[]
  rows: string[][]
}

export const adminPreview: Record<string, Preview> = {
  '/admin': {
    title: 'Platform overview', description: 'Monitor gateway activity, platform revenue, and fleet health.', action: 'View incidents',
    metrics: [{ label: 'Requests / 24h', value: '42.8M', detail: '↑ 4.8%', trend: true }, { label: 'Active accounts', value: '12,482', detail: '+312 this week', trend: true }, { label: 'Platform uptime', value: '99.98%', detail: 'Last 30 days' }],
    columns: ['Service', 'Region', 'Traffic', 'Health'],
    rows: [['Inference gateway', 'Global', '42.8M', 'Operational'], ['Routing control plane', 'Global', '18 paths', 'Operational'], ['Billing ledger', 'US East', '684 events', 'Operational']],
  },
  '/admin/users': {
    title: 'User management', description: 'Find accounts, review access, and manage workspace roles.', action: 'Invite user',
    metrics: [{ label: 'Total users', value: '12,482', detail: '+312 this week', trend: true }, { label: 'Active today', value: '3,108', detail: '24.9% of users' }, { label: 'Pending invites', value: '17', detail: 'Across roles' }],
    columns: ['User', 'Role', 'Last active', 'Status'],
    rows: [['Alex Morgan', 'Owner', '2 min ago', 'Active'], ['Priya Shah', 'Member', '24 min ago', 'Active'], ['Mateo Silva', 'Member', 'Never', 'Invited'], ['Jordan Lee', 'Viewer', 'Yesterday', 'Active']],
  },
  '/admin/routing': {
    title: 'Routing configuration', description: 'Set provider priority, traffic weights, and fallback rules.', action: 'Publish rules',
    metrics: [{ label: 'Active policies', value: '06', detail: '3 regions' }, { label: 'Fallback rate', value: '0.42%', detail: 'Last 24h' }, { label: 'Policy revision', value: 'v28', detail: 'Published Jun 18' }],
    columns: ['Route', 'Strategy', 'Fallback', 'Status'],
    rows: [['default/chat', 'Lowest latency', 'Anthropic', 'Active'], ['budget/chat', 'Lowest cost', 'Mistral', 'Active'], ['eu/regulated', 'Region pinned', 'EU West only', 'Active'], ['staging/chat', 'Weighted 70/30', 'DeepSeek', 'Draft']],
  },
  '/admin/servers': {
    title: 'Server management', description: 'Track regional hosts, load, and maintenance windows.', action: 'Add server',
    metrics: [{ label: 'Online', value: '24', detail: 'Across 3 regions' }, { label: 'CPU average', value: '43%', detail: 'Last 5 min' }, { label: 'Maintenance', value: '01', detail: 'Jun 22, 02:00 UTC' }],
    columns: ['Host', 'Region', 'CPU', 'Health'],
    rows: [['gw-use1-01', 'US East', '42%', 'Operational'], ['gw-euw1-03', 'EU West', '39%', 'Operational'], ['gw-apse1-02', 'AP Southeast', '78%', 'Degraded'], ['gw-use1-04', 'US East', '36%', 'Operational']],
  },
  '/admin/containers': {
    title: 'Container management', description: 'Inspect gateway workloads, replicas, and rollouts.', action: 'View workloads',
    metrics: [{ label: 'Running', value: '76', detail: '78 desired' }, { label: 'Pending', value: '02', detail: 'Waiting on capacity' }, { label: 'Restarts', value: '03', detail: 'Last 24 hours' }],
    columns: ['Workload', 'Replicas', 'Region', 'Status'],
    rows: [['inference-router', '12 / 12', 'Global', 'Running'], ['usage-meter', '6 / 6', 'US East', 'Running'], ['log-ingestor', '2 / 4', 'EU West', 'Pending'], ['billing-worker', '4 / 4', 'US East', 'Running']],
  },
  '/admin/monitoring': {
    title: 'Infrastructure monitoring', description: 'Track latency, errors, and capacity across regions.', action: 'View incidents',
    metrics: [{ label: 'P95 latency', value: '702ms', detail: '↓ 31ms', trend: true }, { label: 'Error rate', value: '0.06%', detail: 'Below 0.1%' }, { label: 'Open alerts', value: '02', detail: 'One high priority' }],
    columns: ['Signal', 'Region', 'Value', 'Health'],
    rows: [['Gateway error rate', 'Global', '0.06%', 'Operational'], ['Ingestion lag', 'EU West', '45s', 'Degraded'], ['Routing P95', 'Global', '702ms', 'Operational']],
  },
  '/admin/transactions': {
    title: 'Transaction management', description: 'Reconcile payments, credit adjustments, and provider charges.', action: 'Export CSV',
    metrics: [{ label: 'Volume / 24h', value: '$18,420', detail: '+6.2%', trend: true }, { label: 'Transactions', value: '684', detail: 'Last 24h' }, { label: 'Needs review', value: '03', detail: 'Pending review' }],
    columns: ['Transaction', 'Type', 'Amount', 'Status'],
    rows: [['txn_8f12', 'Top up', '$100.00', 'Paid'], ['txn_8f11', 'Provider charge', '$42.60', 'Paid'], ['txn_8f10', 'Credit adjustment', '$50.00', 'Review'], ['txn_8f09', 'Top up', '$25.00', 'Paid']],
  },
  '/admin/settings': {
    title: 'Platform settings', description: 'Manage administrative defaults, audit retention, and notifications.', action: 'Save changes',
    metrics: [], columns: ['Setting', 'Value', 'Scope', 'Status'],
    rows: [['Default region', 'US East', 'Platform', 'Active'], ['Audit retention', '90 days', 'Platform', 'Active'], ['Incident notifications', 'Email', 'Operators', 'Enabled']],
  },
}
