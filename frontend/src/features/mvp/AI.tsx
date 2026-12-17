import { useRef, useState, type FormEvent } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DataTable, Metrics, PageHeading, Status } from '@/components/gateway/Surface'
import { action, apiErrorMessage, request } from '@/lib/api'
import { dateTime, fieldClass, ListingStatus, More, usePaged, writeOptions } from './shared'

type Key = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }

export function AI({ csrf }: { csrf: string }) {
  const keys = usePaged<Key>('/api-keys')
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState<Key | null>(null)
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const active = keys.data?.filter((key) => !key.revoked_at) ?? []

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setSecret('')
    setError('')
    try {
      const result = await request<Key & { secret: string }>('/api-keys', writeOptions(csrf, 'POST', { name: name.trim() }))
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
    setBusy(true)
    setError('')
    try {
      await action(`/api-keys/${key.id}`, writeOptions(csrf, 'DELETE'))
      setNotice(`“${key.name}” revoked.`)
      keys.refresh()
      dialog.current?.close()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret)
      setNotice('API key copied.')
    } catch {
      setNotice('Select the key and copy it manually.')
    }
  }

  function open(key: Key | null) {
    select(key)
    setName('')
    setError('')
    setNotice('')
    dialog.current?.showModal()
  }

  return <>
    <PageHeading eyebrow="Workspace / API keys" title="API keys" description="Create and rotate keys. Full secrets are shown only once." focus
      action={<Button aria-haspopup="dialog" onClick={() => open(null)}>Create key</Button>} />
    <Metrics items={[
      { label: 'Active keys', value: keys.data ? active.length : '–', detail: keys.hasMore ? 'Loaded keys' : 'Workspace credentials' },
      { label: 'Used today', value: keys.data ? keys.data.filter((key) => key.last_used_at?.slice(0, 10) === new Date().toISOString().slice(0, 10)).length : '–', detail: 'UTC, loaded keys' },
      { label: 'Revoked', value: keys.data ? keys.data.length - active.length : '–', detail: 'Loaded keys' },
    ]} />
    <ListingStatus error={keys.error} count={keys.data ? 1 : undefined} empty="" />
    {keys.error && <Button variant="outline" onClick={keys.refresh}>Retry</Button>}
    {keys.data && <DataTable title="Workspace keys" filter columns={[
      { label: 'Key name' }, { label: 'Key prefix', secondary: true }, { label: 'Last used', secondary: true }, { label: 'Status' }, { label: 'Actions' },
    ]} rows={keys.data.map((key) => ({ id: key.id, search: [key.name, key.prefix, key.revoked_at ? 'Revoked' : 'Active'].join(' '),
      cells: [key.name, <code>{key.prefix}…</code>, key.last_used_at ? dateTime.format(new Date(key.last_used_at)) : 'Never',
        <Status tone={key.revoked_at ? 'neutral' : 'success'}>{key.revoked_at ? 'Revoked' : 'Active'}</Status>,
        !key.revoked_at && <Button variant="ghost" size="icon" aria-label={`Revoke ${key.name}`} aria-haspopup="dialog" onClick={() => open(key)}><Ellipsis size={18} aria-hidden /></Button>],
    }))} />}
    <More resource={keys} />
    {notice && !secret && <p className="gateway-notice" role="status">{notice}</p>}
    <dialog ref={dialog} className="gateway-dialog" aria-labelledby="key-dialog-title" onCancel={(event) => { if (busy) event.preventDefault() }} onClose={() => { setSecret(''); setError('') }}>
      <div className="form-stack">
        <h2 id="key-dialog-title">{secret ? 'Copy your API key' : selected ? 'Revoke key' : 'Create key'}</h2>
        {secret ? <>
          <p>This secret is shown once. Copy it before closing this dialog.</p>
          <input className={fieldClass} aria-label="New API key" readOnly value={secret} onFocus={(event) => event.target.select()} />
          <div className="button-row"><Button onClick={() => void copy()}>Copy key</Button><Button variant="outline" onClick={() => dialog.current?.close()}>Done</Button></div>
          {notice && <p role="status" className="text-success">{notice}</p>}
        </> : selected ? <>
          <p>Requests using “{selected.name}” will lose access.</p>
          <div className="button-row"><Button variant="danger" disabled={busy} onClick={() => void revoke(selected)}>Revoke key</Button><Button variant="outline" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</Button></div>
        </> : <form className="form-stack" onSubmit={(event) => void create(event)}>
          <label>Key name<input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label>
          <div className="button-row"><Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create key'}</Button><Button variant="outline" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</Button></div>
        </form>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </dialog>
  </>
}
