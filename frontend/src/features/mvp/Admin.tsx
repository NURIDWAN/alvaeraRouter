import { useState, type FormEvent } from 'react'
import { ProviderList } from '@/components/gateway/ProviderList'
import { DataTable, DialogButton, Metrics, PageHeading, Status } from '@/components/gateway/Surface'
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

export function Admin({ csrf, view }: { csrf: string; view: 'models' | 'providers' }) {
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
      if (method === 'POST') target?.reset()
      target?.closest('dialog')?.close()
      refresh()
    } catch (cause) {
      setError(apiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-catalog">
      {view === 'providers' && <>
        <PageHeading eyebrow="Admin / Providers" title="AI provider management" description="Manage provider connections and operational status." focus action={
        <DialogButton label="Add provider" onOpen={() => setError('')}><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          const fields = form(event)
          void save('/admin/providers', 'POST', { name: fields.get('name'), adapter: 'sumopod_ai', enabled: true }, providers.refresh, event.currentTarget)
        }}>
          <label className="min-w-48 flex-1 text-sm">Nama provider<input className={fieldClass} name="name" maxLength={100} required /></label>
          {error && <p className="text-destructive" role="alert">{error}</p>}
          <Button type="submit" disabled={busy}>Add provider</Button>
        </form></DialogButton>} />
        <Metrics items={[
          { label: 'Connected', value: providers.data?.length ?? '–', detail: 'Loaded providers' },
          { label: 'Enabled', value: providers.data?.filter((provider) => provider.enabled).length ?? '–', detail: 'Accepting routes' },
          { label: 'Disabled', value: providers.data?.filter((provider) => !provider.enabled).length ?? '–', detail: 'Excluded from routing' },
        ]} />
        {!!providers.data?.length && <ProviderList title="Provider status" providers={providers.data.slice(0, 3).map((provider) => ({
          name: provider.name, status: provider.enabled ? 'Enabled' : 'Disabled', tone: provider.enabled ? 'success' : 'neutral',
        }))} />}
        <ListingStatus error={providers.error} count={providers.data?.length} empty="Belum ada provider." />
        <DataTable title="Recent records" filter columns={[{ label: 'Provider' }, { label: 'Status' }, { label: 'Actions' }]} rows={(providers.data ?? []).map((provider) => ({
          id: provider.id, search: provider.name + (provider.enabled ? ' Enabled' : ' Disabled'), cells: [provider.name,
            <Status tone={provider.enabled ? 'success' : 'neutral'}>{provider.enabled ? 'Enabled' : 'Disabled'}</Status>,
            <DialogButton label={`Edit ${provider.name}`} iconOnly onOpen={() => setError('')}><form className="form-stack" onSubmit={(event) => {
            const fields = form(event)
            void save(`/admin/providers/${provider.id}`, 'PATCH', { name: fields.get('name'), enabled: fields.get('enabled') === 'on' }, providers.refresh, event.currentTarget)
          }}>
            <label className="min-w-48 flex-1 text-sm">Nama<input className={fieldClass} name="name" defaultValue={provider.name} maxLength={100} required /></label>
            <label className="flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={provider.enabled} /> Aktif</label>
            {error && <p className="text-destructive" role="alert">{error}</p>}
            <Button type="submit" disabled={busy}>Save provider</Button>
          </form></DialogButton>],
        }))} />
        <More resource={providers} />
      </>}
      {view === 'models' && <>
        <PageHeading eyebrow="Admin / Models" title="AI model management" description="Publish, retire, and update model catalog entries." focus action={
        <DialogButton label="Add model" onOpen={() => setError('')}><form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          const fields = form(event)
          void save('/admin/models', 'POST', { provider_id: fields.get('provider'), alias: fields.get('alias'), upstream_model: fields.get('upstream') }, models.refresh, event.currentTarget)
        }}>
          <div className="min-w-36 flex-1 text-sm"><label htmlFor="new-model-provider">Provider</label><select id="new-model-provider" className={fieldClass} name="provider" required>
            <option value="">Pilih provider</option>
            {providers.data?.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select></div>
          <label className="min-w-36 flex-1 text-sm">Alias<input className={fieldClass} name="alias" pattern="[a-zA-Z0-9._\u002D]+" maxLength={128} required /></label>
          <label className="min-w-36 flex-1 text-sm">Model upstream<input className={fieldClass} name="upstream" placeholder="demo-text untuk simulasi" maxLength={128} required /></label>
          {error && <p className="text-destructive" role="alert">{error}</p>}
          {providers.error && <p className="text-destructive" role="alert">{providers.error}</p>}
          <More resource={providers} />
          <Button type="submit" disabled={busy || !providers.data?.length}>Add model</Button>
        </form></DialogButton>} />
        <Metrics items={[
          { label: 'Published', value: models.data?.filter((model) => model.enabled).length ?? '–', detail: 'Loaded models' },
          { label: 'Inactive', value: models.data?.filter((model) => !model.enabled).length ?? '–', detail: 'Loaded models' },
          { label: 'Certified', value: models.data?.filter((model) => model.certification_ref).length ?? '–', detail: 'Loaded models' },
        ]} />
        <ListingStatus error={models.error} count={models.data?.length} empty="Belum ada model." />
        <DataTable title="Recent records" filter columns={[{ label: 'Model' }, { label: 'Provider', secondary: true }, { label: 'Status' }, { label: 'Actions' }]} rows={(models.data ?? []).map((model) => ({
          id: model.id, search: model.alias + (model.enabled ? ' Published' : ' Inactive'), cells: [model.alias,
            providers.data?.find((provider) => provider.id === model.provider_id)?.name ?? '–',
            <Status tone={model.enabled ? 'success' : 'warning'}>{model.enabled ? 'Published' : 'Inactive'}</Status>,
            <DialogButton label={`Manage ${model.alias}`} title={model.alias} iconOnly onOpen={() => setError('')}><div className="form-stack">
              {model.certification_ref && <p className="mono-label">{model.certification_ref}</p>}
              {error && <p className="text-destructive" role="alert">{error}</p>}
              <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                const fields = form(event)
                void save(`/admin/models/${model.id}`, 'PATCH', { provider_id: fields.get('provider'), upstream_model: fields.get('upstream') }, models.refresh, event.currentTarget)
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
              <Button variant="outline" type="button" aria-expanded={selection === model.id} onClick={() => select(selection === model.id ? '' : model.id)}>Manage prices</Button>
              {selected?.id === model.id && <Pricing key={selected.id} model={selected} csrf={csrf} refresh={models.refresh} />}
            </div></DialogButton>],
        }))} />
        <More resource={models} />
      </>}
    </div>
  )
}
