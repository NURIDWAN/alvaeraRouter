import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { apiErrorMessage, request } from '@/lib/api'
import { dateTime, fieldClass, idr, ListingStatus, More, sectionClass, usePaged, writeOptions } from './shared'

type Provider = { id: string; name: string; enabled: boolean }
type Model = { id: string; provider_id: string; alias: string; upstream_model: string; enabled: boolean; active_price_id: string | null; certification_ref: string | null }
type Price = { id: string; version: number; input_microidr_per_million_tokens: string; output_microidr_per_million_tokens: string; created_at: string }

function form(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return new FormData(event.currentTarget)
}

function Pricing({ model, csrf, refresh }: { model: Model; csrf: string; refresh: () => void }) {
  const path = `/admin/models/${model.id}/prices`
  const prices = usePaged<Price>(path)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function create(event: FormEvent<HTMLFormElement>) {
    const target = event.currentTarget
    const fields = form(event)
    setBusy(true)
    setError('')
    try {
      await request<Price>(path, writeOptions(csrf, 'POST', {
        input_microidr_per_million_tokens: String(fields.get('input')),
        output_microidr_per_million_tokens: String(fields.get('output')),
      }))
      target.reset()
      prices.refresh()
      refresh()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className={sectionClass}>
      <h2 className="text-lg font-semibold">Harga {model.alias}</h2>
      <p className="text-sm text-muted-foreground">Masukkan tarif dalam mikro-IDR per satu juta token. Harga baru langsung aktif.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void create(event)}>
        <label className="min-w-32 flex-1 text-sm">Token masuk<input className={fieldClass} name="input" inputMode="numeric" pattern="[0-9]+" required /></label>
        <label className="min-w-32 flex-1 text-sm">Token keluar<input className={fieldClass} name="output" inputMode="numeric" pattern="[0-9]+" required /></label>
        <Button type="submit" disabled={busy}>Aktifkan harga baru</Button>
      </form>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <ListingStatus error={prices.error} count={prices.data?.length} empty="Belum ada harga." />
      {prices.data?.map((price) => (
        <p key={price.id} className="border-t border-border pt-3 text-sm">
          Versi {price.version}{price.id === model.active_price_id && ' (aktif)'} · {idr(price.input_microidr_per_million_tokens)} masuk · {idr(price.output_microidr_per_million_tokens)} keluar · {dateTime.format(new Date(price.created_at))}
        </p>
      ))}
      <More resource={prices} />
    </section>
  )
}

export function Admin({ csrf }: { csrf: string }) {
  const providers = usePaged<Provider>('/admin/providers')
  const models = usePaged<Model>('/admin/models')
  const [selection, select] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = models.data?.find((row) => row.id === selection)

  async function save(path: string, method: 'POST' | 'PATCH', body: unknown, refresh: () => void, target?: HTMLFormElement) {
    setBusy(true)
    setError('')
    try {
      await request(path, writeOptions(csrf, method, body))
      target?.reset()
      refresh()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <section className={sectionClass}>
        <h2 className="text-lg font-semibold">Provider AI</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          const fields = form(event)
          void save('/admin/providers', 'POST', { name: fields.get('name'), adapter: 'sumopod_ai', enabled: true }, providers.refresh, event.currentTarget)
        }}>
          <label className="min-w-48 flex-1 text-sm">Nama provider<input className={fieldClass} name="name" maxLength={100} required /></label>
          <Button type="submit" disabled={busy}>Tambah provider</Button>
        </form>
        <ListingStatus error={providers.error} count={providers.data?.length} empty="Belum ada provider." />
        {providers.data?.map((provider) => (
          <form key={provider.id} className="flex flex-wrap items-end gap-3 border-t border-border pt-3" onSubmit={(event) => {
            const fields = form(event)
            void save(`/admin/providers/${provider.id}`, 'PATCH', { name: fields.get('name'), enabled: fields.get('enabled') === 'on' }, providers.refresh)
          }}>
            <label className="min-w-48 flex-1 text-sm">Nama<input className={fieldClass} name="name" defaultValue={provider.name} maxLength={100} required /></label>
            <label className="flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={provider.enabled} /> Aktif</label>
            <Button type="submit" disabled={busy}>Simpan provider</Button>
          </form>
        ))}
        <More resource={providers} />
      </section>
      <section className={sectionClass}>
        <h2 className="text-lg font-semibold">Model AI</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          const fields = form(event)
          void save('/admin/models', 'POST', { provider_id: fields.get('provider'), alias: fields.get('alias'), upstream_model: fields.get('upstream') }, models.refresh, event.currentTarget)
        }}>
          <div className="min-w-36 flex-1 text-sm"><label htmlFor="new-model-provider">Provider</label><select id="new-model-provider" className={fieldClass} name="provider" required>
            <option value="">Pilih provider</option>
            {providers.data?.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select></div>
          <label className="min-w-36 flex-1 text-sm">Alias<input className={fieldClass} name="alias" pattern="[a-zA-Z0-9._\u002D]+" maxLength={128} required /></label>
          <label className="min-w-36 flex-1 text-sm">Model upstream<input className={fieldClass} name="upstream" placeholder="demo-text untuk simulasi" maxLength={128} required /></label>
          <Button type="submit" disabled={busy || !providers.data?.length}>Tambah model</Button>
        </form>
        <ListingStatus error={models.error} count={models.data?.length} empty="Belum ada model." />
        {models.data?.map((model) => (
          <div key={model.id} className="space-y-2 border-t border-border pt-3">
            <p className="text-sm font-medium">{model.alias} · {model.enabled ? 'Aktif' : 'Nonaktif'}{model.certification_ref && ` · ${model.certification_ref}`}</p>
            <div className="flex flex-wrap items-end gap-2">
              <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                const fields = form(event)
                void save(`/admin/models/${model.id}`, 'PATCH', { provider_id: fields.get('provider'), upstream_model: fields.get('upstream') }, models.refresh)
              }}>
                <label className="text-sm">Provider<select className={fieldClass} name="provider" disabled={model.enabled} defaultValue={model.provider_id}>
                  {!providers.data?.some((provider) => provider.id === model.provider_id) && <option value={model.provider_id}>{model.provider_id}</option>}
                  {providers.data?.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
                </select></label>
                <label className="text-sm">Model upstream<input className={fieldClass} name="upstream" disabled={model.enabled} defaultValue={model.upstream_model} maxLength={128} required /></label>
                {!model.enabled && <Button type="submit" disabled={busy}>Simpan mapping</Button>}
              </form>
              <Button variant="outline" type="button" disabled={busy || (!model.enabled && !model.active_price_id)} onClick={() => void save(`/admin/models/${model.id}`, 'PATCH', { enabled: !model.enabled }, models.refresh)}>
                {model.enabled ? 'Nonaktifkan' : 'Aktifkan'}
              </Button>
              <Button variant="outline" type="button" aria-pressed={selection === model.id} onClick={() => select(model.id)}>Kelola harga</Button>
            </div>
          </div>
        ))}
        <More resource={models} />
      </section>
      {selected && <Pricing key={selected.id} model={selected} csrf={csrf} refresh={models.refresh} />}
    </div>
  )
}
