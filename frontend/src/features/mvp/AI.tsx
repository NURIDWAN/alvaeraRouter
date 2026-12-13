import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Table, TableCell, TableHead } from '@/components/ui/table'
import { action, apiErrorMessage, request } from '@/lib/api'
import { dateTime, fieldClass, idr, ListingStatus, More, sectionClass, usePaged, writeOptions } from './shared'

type Key = { id: string; name: string; prefix: string; last_used_at: string | null; revoked_at: string | null }
type Usage = {
  id: string
  model: string
  status: string
  input_tokens: number | null
  output_tokens: number | null
  cost_microidr: string | null
  error_code: string | null
  created_at: string
}
const usageStatus: Record<string, string> = {
  reserved: 'Saldo ditahan',
  dispatched: 'Diproses',
  succeeded: 'Berhasil',
  failed: 'Gagal',
  needs_review: 'Perlu ditinjau',
}

export function AI({ csrf }: { csrf: string }) {
  const keys = usePaged<Key>('/api-keys')
  const usage = usePaged<Usage>('/usage')
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setSecret('')
    setError('')
    try {
      const result = await request<Key & { secret: string }>('/api-keys', writeOptions(csrf, 'POST', { name }))
      setSecret(result.data.secret)
      setName('')
      keys.refresh()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function revoke(key: Key) {
    if (!window.confirm(`Cabut API key “${key.name}”?`)) return
    setBusy(true)
    setError('')
    try {
      await action(`/api-keys/${key.id}`, writeOptions(csrf, 'DELETE'))
      setSecret('')
      keys.refresh()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className={sectionClass}>
        <h2 className="text-lg font-semibold">API key</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void create(event)}>
          <label className="min-w-48 flex-1 text-sm">Nama key
            <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required />
          </label>
          <Button type="submit" disabled={busy}>Buat API key</Button>
        </form>
        {error && <p className="text-destructive" role="alert">{error}</p>}
        {secret && (
          <div className="rounded-lg bg-warning-surface p-3">
            <p id="key-once" className="text-sm font-medium" role="status">Salin API key. Secret ini tampil sekali.</p>
            <input className={fieldClass} aria-labelledby="key-once" readOnly value={secret} onFocus={(event) => event.target.select()} />
            <Button className="mt-2" variant="outline" type="button" onClick={() => setSecret('')}>Sembunyikan</Button>
          </div>
        )}
        <ListingStatus error={keys.error} count={keys.data?.length} empty="Belum ada API key." />
        {keys.data?.map((key) => (
          <div key={key.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div><p className="font-medium">{key.name}</p><p className="text-sm text-muted-foreground">{key.prefix} · {key.revoked_at ? 'Dicabut' : 'Aktif'}</p></div>
            {!key.revoked_at && <Button variant="danger" type="button" disabled={busy} onClick={() => void revoke(key)}>Cabut</Button>}
          </div>
        ))}
        <More resource={keys} />
      </section>
      <section className={sectionClass}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="usage-heading" className="text-lg font-semibold">Riwayat penggunaan AI</h2>
          <Button variant="outline" type="button" onClick={usage.refresh}>Muat ulang</Button>
        </div>
        <ListingStatus error={usage.error} count={usage.data?.length} empty="Belum ada penggunaan AI." />
        {!!usage.data?.length && (
          <Table aria-labelledby="usage-heading">
            <thead>
              <tr>
                <TableHead>Model dan status</TableHead>
                <TableHead>Input</TableHead>
                <TableHead>Output</TableHead>
                <TableHead>Biaya</TableHead>
                <TableHead>Waktu</TableHead>
              </tr>
            </thead>
            <tbody>
              {usage.data.map((entry) => (
                <tr key={entry.id}>
                  <TableCell className="whitespace-nowrap font-medium">
                    {entry.model} · {usageStatus[entry.status] ?? entry.status}
                    {entry.error_code && <p className="mt-1 font-mono text-xs text-destructive">{entry.error_code}</p>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{entry.input_tokens ?? '–'} token</TableCell>
                  <TableCell className="whitespace-nowrap">{entry.output_tokens ?? '–'} token</TableCell>
                  <TableCell className="whitespace-nowrap">{entry.cost_microidr === null ? 'Belum tersedia' : idr(entry.cost_microidr)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime.format(new Date(entry.created_at))}</TableCell>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <More resource={usage} />
      </section>
    </div>
  )
}
