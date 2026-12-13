import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { apiErrorMessage, request } from '@/lib/api'
import { fieldClass, ListingStatus, More, sectionClass, usePaged, useResource, writeOptions } from './shared'

type Template = { id: string; name: string; cpu_millis: number; memory_mib: number; pids_limit: number }
type Container = { id: string; name: string; state: string; active_operation_id: string | null }
type Operation = { id: string; container_id: string; action: string; status: string; error_code: string | null }
const stateLabel: Record<string, string> = {
  provisioning: 'Disiapkan', running: 'Berjalan', stopped: 'Berhenti', missing: 'Hilang', error: 'Gagal',
}
const operationLabel: Record<string, string> = {
  queued: 'Dalam antrean', running: 'Sedang berjalan', succeeded: 'Selesai', failed: 'Gagal', unknown: 'Perlu ditinjau',
}

export function Containers({ csrf, owner }: { csrf: string; owner: string }) {
  const templates = useResource<Template[]>('/container-templates')
  const containers = usePaged<Container>('/containers')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [operation, setOperation] = useState<Operation>()
  const [logs, setLogs] = useState<{ id: string; name: string; text: string; truncated: boolean }>()
  const refresh = containers.refresh
  const operationID = operation && ['queued', 'running'].includes(operation.status)
    ? operation.id
    : containers.data?.find((row) => row.active_operation_id && row.active_operation_id !== operation?.id)?.active_operation_id
  useEffect(() => {
    if (!operationID) return
    const controller = new AbortController()
    let timer: number | undefined
    async function poll() {
      try {
        const result = await request<Operation>(`/container-operations/${operationID}`, { signal: controller.signal })
        if (controller.signal.aborted) return
        setOperation(result.data)
        if (['queued', 'running'].includes(result.data.status)) timer = window.setTimeout(() => void poll(), 1200)
        else refresh()
      } catch (cause) {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause))
      }
    }
    timer = window.setTimeout(() => void poll(), 700)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [operationID, refresh])

  async function send(path: string, method: 'POST' | 'DELETE', body?: unknown) {
    const signature = `container-operation:${owner}:${JSON.stringify([method, path, body])}`
    const key = sessionStorage.getItem(signature) ?? crypto.randomUUID()
    sessionStorage.setItem(signature, key)
    setBusy(true)
    setError('')
    try {
      const result = await request<Operation>(path, writeOptions(csrf, method, body, key))
      sessionStorage.removeItem(signature)
      setOperation(result.data)
      refresh()
      return true
    } catch (cause) {
      setError(apiErrorMessage(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function deploy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = event.currentTarget
    const fields = new FormData(target)
    if (await send('/containers', 'POST', { name: fields.get('name'), template_id: fields.get('template') })) target.reset()
  }

  async function showLogs(row: Container) {
    setError('')
    try {
      const result = await request<{ text: string; truncated: boolean }>(`/containers/${row.id}/logs?tail=100`)
      setLogs({ id: row.id, name: row.name, ...result.data })
    } catch (cause) {
      setError(apiErrorMessage(cause))
    }
  }

  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Kelola container</h2>
        <Button variant="outline" type="button" onClick={refresh}>Muat ulang</Button>
      </div>
      <ListingStatus error={templates.error} count={templates.data?.length} empty="Runtime belum diaktifkan." />
      {!!templates.data?.length && (
        <>
          <p className="text-sm text-muted-foreground">Mode simulasi container</p>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void deploy(event)}>
            <label className="min-w-36 flex-1 text-sm">Nama container<input className={fieldClass} name="name" maxLength={64} required /></label>
            <label className="min-w-36 flex-1 text-sm">Template<select className={fieldClass} name="template" required>
              {templates.data.map((template) => <option key={template.id} value={template.id}>{template.name} · {template.memory_mib} MiB</option>)}
            </select></label>
            <Button type="submit" disabled={busy}>Deploy</Button>
          </form>
        </>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {operation && <p role="status" className="text-sm">{operation.action} · {operationLabel[operation.status] ?? operation.status}{operation.error_code && ` · ${operation.error_code}`}</p>}
      <ListingStatus error={containers.error} count={containers.data?.length} empty="Belum ada container." />
      {containers.data?.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div><p className="font-medium">{row.name}</p><p className="text-sm text-muted-foreground">{stateLabel[row.state] ?? row.state}{row.active_operation_id && ' · Operasi aktif'}</p></div>
          <div className="flex flex-wrap gap-2">
            {row.state === 'running' && ['stop', 'restart'].map((action) => (
              <Button key={action} variant="outline" type="button" disabled={busy || Boolean(row.active_operation_id)} onClick={() => void send(`/containers/${row.id}/actions`, 'POST', { action })}>{action === 'stop' ? 'Stop' : 'Restart'}</Button>
            ))}
            {row.state === 'stopped' && <Button variant="outline" type="button" disabled={busy || Boolean(row.active_operation_id)} onClick={() => void send(`/containers/${row.id}/actions`, 'POST', { action: 'start' })}>Start</Button>}
            {['running', 'stopped'].includes(row.state) && <Button variant="outline" type="button" onClick={() => void showLogs(row)}>Lihat log</Button>}
            <Button variant="danger" type="button" disabled={busy || Boolean(row.active_operation_id)} onClick={() => {
              if (window.confirm(`Hapus container “${row.name}”?`)) {
                if (logs?.id === row.id) setLogs(undefined)
                void send(`/containers/${row.id}`, 'DELETE')
              }
            }}>Hapus</Button>
          </div>
        </div>
      ))}
      <More resource={containers} />
      {logs && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-medium">Log {logs.name}</h3><Button variant="outline" type="button" onClick={() => setLogs(undefined)}>Tutup log</Button>
          </div>
          <pre className="max-h-60 overflow-auto wrap-anywhere whitespace-pre-wrap rounded-lg bg-slate-950 p-3 text-sm text-slate-100">{logs.text || 'Belum ada log.'}</pre>
          {logs.truncated && <p className="text-sm">Snapshot log dipotong.</p>}
        </div>
      )}
    </section>
  )
}
