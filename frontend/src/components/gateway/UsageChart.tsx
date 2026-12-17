import { Card } from '@/components/ui/card'
import type { Metric } from './Surface'

export type ChartBucket = { label: string; input: number; output: number }

export function UsageChart({ title, metrics, buckets }: { title: string; metrics: Metric[]; buckets: ChartBucket[] }) {
  const peak = Math.max(1, ...buckets.map(({ input, output }) => input + output))
  return <Card className="usage-chart">
    <h2>{title}</h2>
    <dl className="chart-metrics">{metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {buckets.length ? <>
      <div className="chart-bars" role="img" aria-label={buckets.map(({ label, input, output }) => `${label}: ${input} input, ${output} output`).join('; ')}>
        {buckets.map(({ label, input, output }) => <div key={label} title={`${label}: ${input} input, ${output} output`} aria-hidden>
          <i className="output-bar" style={{ height: (output / peak) * 100 + '%' }} /><i className="input-bar" style={{ height: (input / peak) * 100 + '%' }} />
        </div>)}
      </div>
      <p className="chart-legend mono-label"><span>Input</span><span>Output</span> · UTC</p>
    </> : <p className="chart-empty" role="status">No token activity in this period.</p>}
  </Card>
}
