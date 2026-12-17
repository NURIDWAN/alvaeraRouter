import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Copy, Ellipsis, ListFilter, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableCell, TableHead } from '@/components/ui/table'
import { href } from '@/lib/routes'

export function LinkButton({ to, children, outline = false }: { to: string; children: ReactNode; outline?: boolean }) {
  return <a className={outline ? 'gateway-button gateway-button-outline' : 'gateway-button'} href={href(to)}>{children}</a>
}

export function PageHeading({ eyebrow, title, description, action, focus }: {
  eyebrow: string; title: string; description?: string; action?: ReactNode; focus?: boolean
}) {
  return <div className="gateway-heading">
    <div><p className="eyebrow">{eyebrow}</p><h1 id="page-title" tabIndex={focus ? -1 : undefined}>{title}</h1>
      {description && <p className="heading-description">{description}</p>}
    </div>
    {action && <div className="heading-action">{action}</div>}
  </div>
}

export type Metric = { label: string; value: ReactNode; detail?: string; trend?: boolean }

export function Metrics({ items }: { items: Metric[] }) {
  return <div className="metric-grid">{items.map(({ label, value, detail, trend }) => <Card key={label} className="metric">
    <p>{label}</p><strong>{value}</strong>{detail && <small className={trend ? 'text-success' : ''}>{detail}</small>}
  </Card>)}</div>
}

export function Status({ children, tone = 'success' }: { children: ReactNode; tone?: 'success' | 'warning' | 'error' | 'neutral' }) {
  return <span className={'status-text status-' + tone}>{children}</span>
}

export function DataTable({ title, columns, rows, compact = false, filter = false, extra }: {
  title: string
  columns: { label: string; secondary?: boolean }[]
  rows: { id: string; cells: ReactNode[]; search?: string }[]
  compact?: boolean
  filter?: boolean
  extra?: ReactNode
}) {
  const id = useId()
  const [filtering, setFiltering] = useState(false)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [allColumns, setAllColumns] = useState(false)
  const [small, setSmall] = useState(() => window.matchMedia('(max-width: 47.999rem)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 47.999rem)')
    const onChange = () => setSmall(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  const visible = rows.filter((row) => (row.search ?? row.cells.filter((cell) => typeof cell === 'string').join(' ')).toLowerCase().includes(query.trim().toLowerCase()))
  const pageSize = filter ? (small ? 3 : 8) : Math.max(1, visible.length)
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize))
  const current = Math.min(page, pageCount)
  const visibleRows = visible.slice((current - 1) * pageSize, current * pageSize)
  return <section className="gateway-records">
    <div className="section-heading">
      <h2 id={id} className={compact ? 'sr-only' : undefined}>{title}</h2>
      {pageCount > 1 && <nav className="table-pagination" aria-label={title + ' pages'}>
        <button type="button" aria-label="Previous records page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16} /></button>
        <span className="mono-label" aria-live="polite">{current}/{pageCount}</span>
        <button type="button" aria-label="Next records page" disabled={current === pageCount} onClick={() => setPage(current + 1)}><ChevronRight size={16} /></button>
      </nav>}
      {filter && <Button variant="outline" className="filter-control" aria-expanded={filtering} onClick={() => { setFiltering(!filtering); setQuery(''); setPage(1) }}><ListFilter size={18} aria-hidden /> Filter</Button>}
      {extra}
    </div>
    {filtering && <div className="table-filter-options">
      <label className="search-control"><span className="sr-only">Filter {title}</span><input autoFocus type="search" value={query} placeholder="Filter records" onChange={(event) => { setQuery(event.target.value); setPage(1) }} /></label>
      {small && columns.some((column) => column.secondary) && <Button variant="outline" aria-pressed={allColumns} onClick={() => setAllColumns(!allColumns)}>Show all columns</Button>}
    </div>}
    <Table aria-labelledby={id} className={`gateway-table ${allColumns ? 'gateway-table-expanded' : ''}`} data-with-actions={columns.at(-1)?.label === 'Actions' || undefined}>
      <thead><tr>{columns.map(({ label, secondary }) => <TableHead key={label} className={secondary ? 'secondary-column' : undefined}>{label === 'Actions' ? <span className="sr-only">{label}</span> : label}</TableHead>)}</tr></thead>
      <tbody>
        {visibleRows.map((row) => <tr key={row.id}>{row.cells.map((cell, index) => <TableCell key={columns[index].label} className={columns[index].secondary ? 'secondary-column' : undefined}>{cell}</TableCell>)}</tr>)}
        {!visible.length && <tr><TableCell colSpan={columns.length} className="text-muted-foreground">{query ? 'No matching records.' : 'No records yet.'}</TableCell></tr>}
      </tbody>
    </Table>
  </section>
}

export function DialogButton({ label, title, children, outline, iconOnly, onOpen }: { label: string; title?: string; children: ReactNode; outline?: boolean; iconOnly?: boolean; onOpen?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  return <>
    <Button variant={iconOnly ? 'ghost' : outline ? 'outline' : 'primary'} size={iconOnly ? 'icon' : 'default'} aria-haspopup="dialog"
      aria-label={iconOnly ? label : undefined} onClick={() => { onOpen?.(); dialog.current?.showModal() }}>{iconOnly ? <Ellipsis size={18} aria-hidden /> : label}</Button>
    <dialog className="gateway-dialog" ref={dialog} aria-labelledby={id} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close() }}>
      <div className="space-y-4">
        <div className="section-heading"><h2 id={id}>{title ?? label}</h2><Button variant="ghost" size="icon" aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={18} /></Button></div>
        {children}
      </div>
    </dialog>
  </>
}

export function CodeBlock({ code, language = 'Bash' }: { code: string; language?: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setFeedback('Copied')
    } catch {
      setFeedback('Select the code to copy it.')
    }
  }
  return <div className="code-block">
    <div className="section-heading"><span className="eyebrow">{language}</span>
      <Button variant="ghost" size="icon" aria-label="Copy code" onClick={() => void copy()}>{feedback === 'Copied' ? <Check size={16} /> : <Copy size={16} />}</Button>
    </div>
    <pre><code>{code}</code></pre><span role="status" className="text-xs text-success">{feedback}</span>
  </div>
}

export function downloadCsv(filename: string, columns: string[], records: (string | number | null)[][]) {
  const lines = [columns, ...records].map((record) => record.map((cell) => {
    const value = String(cell ?? '')
    const text = typeof cell === 'string' && /^[\s]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value
    return '"' + text.replaceAll('"', '""') + '"'
  }).join(','))
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
