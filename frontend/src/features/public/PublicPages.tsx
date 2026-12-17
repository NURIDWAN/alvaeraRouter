import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, CircleCheck, ListFilter, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CodeBlock, DataTable, DialogButton, LinkButton, PageHeading, Status } from '@/components/gateway/Surface'
import { PublicFooter, PublicHeader } from '@/components/layout/SiteChrome'
import { apiURL } from '@/lib/api-origin'
import { href, navigate } from '@/lib/routes'
import { ProviderLogo } from '@/components/gateway/ProviderLogo'
import { ModelCard } from './ModelCard'
import { HeroSection } from './hero/HeroSection'
import { models, usd, type CatalogModel } from './catalog'

const providers = [...new Set(models.map((model) => model.provider))]
const rateColumns = [
  { label: 'Model' }, { label: 'Provider', secondary: true }, { label: 'Context', secondary: true },
  { label: 'Input / 1M' }, { label: 'Output / 1M' },
]
const examplePrompt = 'Explain provider fallback in two short sentences.'
const exampleResponse = 'If the first provider is unavailable, the gateway tries the next eligible provider. Your API call stays the same.'

function RateTable({ title }: { title: string }) {
  return <DataTable title={title} columns={rateColumns} rows={models.slice(0, 3).map((model) => ({
    id: model.id, cells: [model.name, model.provider, model.context, usd(model.input), usd(model.output)],
  }))} />
}

function Landing({ signedIn }: { signedIn: boolean }) {
  return <>
    <HeroSection signedIn={signedIn} sampleCount={models.length} />
    <section className="landing-models"><h2>Start with a model</h2><div className="reference-grid">{models.slice(0, 3).map((model) => <ModelCard model={model} key={model.id} />)}</div></section>
    <a className="landing-mobile-link" href={href('/models')}>Explore the model catalog <ArrowRight size={18} /></a>
  </>
}

function Marketplace({ initialProvider }: { initialProvider: string }) {
  const [query, setQuery] = useState('')
  const [provider, setProvider] = useState(initialProvider)
  const [capability, setCapability] = useState('')
  const [sort, setSort] = useState('popular')
  const [page, setPage] = useState(1)
  const [showFilters, setShowFilters] = useState(false)
  const activeFilter = provider || query.trim() || capability
  const filtered = models.filter((model) => (!provider || model.provider === provider)
    && (!capability || capability === 'text') && `${model.name} ${model.provider}`.toLowerCase().includes(query.trim().toLowerCase()))
  if (sort === 'cheapest') filtered.sort((left, right) => left.input - right.input)
  if (sort === 'name') filtered.sort((left, right) => left.name.localeCompare(right.name))
  const pages = Math.max(1, Math.ceil(filtered.length / 3))
  return <>
    <PageHeading eyebrow="Model catalog" title="Find the right model" description="Compare context windows, capabilities, and per-token pricing across providers." />
    <div className="catalog-controls">
      <label className="search-control"><Search size={18} aria-hidden /><span className="sr-only">Search models</span><input type="search" placeholder="Search models by name or provider" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} /></label>
      <Button variant="ghost" size="icon" className="catalog-filter-button" aria-label="Model filters" aria-expanded={showFilters} aria-controls="model-filters" onClick={() => setShowFilters(!showFilters)}><ListFilter size={17} aria-hidden /></Button>
      <div className={`catalog-selects ${showFilters ? 'catalog-selects-open' : ''}`} id="model-filters">
        <select aria-label="Provider" value={provider} onChange={(event) => { setProvider(event.target.value); setPage(1) }}><option value="">All providers</option>{providers.map((name) => <option key={name}>{name}</option>)}</select>
        <select aria-label="Capability" value={capability} onChange={(event) => { setCapability(event.target.value); setPage(1) }}><option value="">All capabilities</option><option value="text">Text</option><option value="image">Image</option></select>
        <select aria-label="Sort models" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1) }}><option value="popular">Sort: Popular</option><option value="cheapest">Price: Low to high</option><option value="name">Name: A–Z</option></select>
      </div>
    </div>
    <div className="section-heading catalog-count">
      <p className="mono-label" aria-live="polite">{filtered.length} sample models · {activeFilter ? 'Filtered results' : 'Top picks'}</p>
      {pages > 1 && <nav className="catalog-mobile-pagination" aria-label="Sample model pages">
        <button type="button" aria-label="Previous model page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
        <span className="mono-label">{page}/{pages}</span>
        <button type="button" aria-label="Next model page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
      </nav>}
    </div>
    <div className="reference-grid catalog-grid">
      {filtered.map((model, index) => (
        <div key={model.id} className={index >= (page - 1) * 3 && index < page * 3 ? 'catalog-mobile-current' : undefined}><ModelCard model={model} /></div>
      ))}
    </div>
    {!filtered.length && <p className="gateway-panel panel-empty" role="status">No matching models. Try another provider or search term.</p>}
    {filtered.length > 0 && <div className="catalog-pagination gateway-panel">
      <span className="mono-label">1–{filtered.length} of {filtered.length}</span><span aria-current="page">1</span>
    </div>}
  </>
}

function ModelDetail({ model }: { model: CatalogModel }) {
  return <>
    <PageHeading eyebrow={`Models / ${model.provider}`} title={model.name} description={model.id === 'deepseek-flash' ? 'A fast reasoning model for low-latency text generation and structured output.' : model.description} />
    <div className="button-row detail-actions"><LinkButton to={`/playground?model=${model.id}`}>Try in playground</LinkButton><LinkButton to="/docs?topic=reference" outline>API reference</LinkButton></div>
    <div className="detail-grid">
      <Card><h2>Model overview</h2><p>{model.id === 'deepseek-flash' ? 'Use DeepSeek Flash for real-time agents, data extraction, and high-volume text workflows. This model supports streaming, tool calling, and structured JSON.' : model.description}</p>
        <p className="eyebrow model-context">{model.provider.toLowerCase()}/{model.name.split(' ').at(-1)?.toLowerCase()} · {model.context} context · sample model</p>
        <CodeBlock language="JSON" code={`{
  "model": "${model.id}",
  "messages": [{ "role": "user", "content": "Hello!" }]
}`} />
      </Card>
      <Card><h2>Token pricing</h2><dl className="price-pairs"><div><dt>Input</dt><dd>{usd(model.input)}</dd></div><div><dt>Output</dt><dd>{usd(model.output)}</dd></div></dl><p>Sample rates in USD per 1M tokens.</p></Card>
    </div>
    <div className="desktop-rates"><RateTable title="Compare alternatives" /></div>
  </>
}

function Providers() {
  const [expanded, setExpanded] = useState(false)
  return <>
    <PageHeading eyebrow="Provider directory" title="One gateway, many providers" description="Find the providers behind your models and review their availability." />
    <div className="provider-count"><strong>{providers.length} providers</strong><span className="eyebrow">Sample directory</span>
      <Button className="provider-more" variant="ghost" size="icon" aria-expanded={expanded} aria-controls="provider-directory" aria-label={expanded ? 'Show fewer providers' : 'Show all providers'} onClick={() => setExpanded(!expanded)}><ChevronRight size={18} /></Button>
    </div>
    <div id="provider-directory" className={`reference-grid provider-grid ${expanded ? 'provider-grid-expanded' : ''}`}>{providers.map((name) => <Card key={name}>
      <div className="model-card-title"><ProviderLogo name={name} /><div><h2>{name}</h2><Status tone={name === 'OpenAI' ? 'warning' : 'success'}>{name === 'OpenAI' ? 'Degraded' : 'Operational'}</Status></div></div>
      <p>Route requests to {name} through the unified API.</p>
      <a className="eyebrow" href={href('/models?provider=' + encodeURIComponent(name))}>View models <ArrowRight size={13} aria-hidden /></a>
    </Card>)}</div>
  </>
}

function Pricing({ signedIn }: { signedIn: boolean }) {
  return <>
    <PageHeading eyebrow="Transparent pricing" title="Pay for what you use" description="No monthly minimum. Prepay for inference and see input and output rates before you send a request." />
    <div className="reference-grid pricing-grid">
      <Card className="preferred-plan"><p className="eyebrow">Developer</p><h2>Pay as you go</h2><p>Unified API · Model catalog · Usage dashboard</p><LinkButton to={signedIn ? '/workspace/credits' : '/login'}>Add credits</LinkButton></Card>
      <Card><p className="eyebrow">Teams</p><h2>Shared credits</h2><p>All developer features · Group billing · Workspace roles</p><DialogButton label="Create workspace" outline><p>Shared team workspaces are shown in the design preview. You can create an individual account today.</p><LinkButton to="/register">Create account</LinkButton></DialogButton></Card>
      <Card><p className="eyebrow">Enterprise</p><h2>Custom terms</h2><p>Routing policies · Support SLA · Invoiced billing</p><LinkButton to="/docs?topic=support" outline>Contact sales</LinkButton></Card>
    </div>
    <div className="desktop-rates"><RateTable title="Representative model rates" /></div>
    <p className="mobile-rates-note">Sample rates are listed in USD per million tokens in the catalog.</p>
  </>
}

const docsTopics = [
  ['quickstart', 'Quickstart'], ['authentication', 'Authentication'], ['reference', 'API reference'],
  ['routing', 'Model routing'], ['errors', 'Errors and limits'],
]
const supplemental: Record<string, { title: string; body: string }> = {
  privacy: { title: 'Privacy', body: 'Keep API keys and request contents private. Use a dedicated key for each environment and revoke keys that are no longer in use.' },
  terms: { title: 'Terms', body: 'Example catalog rates and service descriptions are for orientation. The workspace shows your credit balance and actual usage charges.' },
  support: { title: 'Support', body: 'Check System status for gateway readiness. For an account or billing issue, share the request ID with your platform operator.' },
  changelog: { title: 'Changelog', body: 'The current gateway supports text completions, API key management, usage reporting, and prepaid credits.' },
}

function Docs({ topic }: { topic: string }) {
  const base = new URL(apiURL('/v1'), window.location.origin).href
  const curl = [
    `curl ${base}/chat/completions`,
    '  -H "Authorization: Bearer ${ALVAERA_API_KEY}"',
    "  -H 'Content-Type: application/json'",
    "  -d '{\"model\":\"YOUR_MODEL_ALIAS\",\"messages\":[{\"role\":\"user\",\"content\":\"Hello!\"}]}'",
  ].join(' ' + String.fromCharCode(92) + '\n')
  const extra = Object.hasOwn(supplemental, topic) ? supplemental[topic] : undefined
  return <>
    <PageHeading eyebrow="Developer documentation" title="Make your first request" description="Call any supported model with your existing OpenAI-compatible client." />
    <div className="docs-layout gateway-panel">
      <nav aria-label="Documentation"><h2>Documentation</h2>{docsTopics.map(([key, label]) => <a href={href('/docs?topic=' + key)} key={key} aria-current={topic === key ? 'page' : undefined}>{label}</a>)}</nav>
      <article key={topic}>
        <label className="docs-mobile-topics"><span className="sr-only">Documentation topic</span>
          <select value={docsTopics.some(([key]) => key === topic) ? topic : ''} onChange={(event) => navigate('/docs?topic=' + event.target.value)}>
            {!docsTopics.some(([key]) => key === topic) && <option value="">Topics</option>}
            {docsTopics.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </label>
        {topic === 'quickstart' && <>
          <h2>Quickstart</h2><p>Create an API key and set it as ALVAERA_API_KEY. Never commit the secret to source control.</p>
          <h3>1. Set your API key</h3><CodeBlock code={'export ALVAERA_API_KEY="your-key"'} />
          <h3>2. Send a chat request</h3><CodeBlock code={curl} />
          <a className="eyebrow" href={href('/docs?topic=authentication')}>Next → Authentication</a>
        </>}
        {topic === 'authentication' && <><h2>Authentication</h2><p>Use a workspace API key as a bearer token. The complete secret is shown once when you create a key.</p><CodeBlock code={'Authorization: Bearer $ALVAERA_API_KEY'} language="HTTP" /><LinkButton to="/workspace/keys">Manage API keys</LinkButton></>}
        {topic === 'reference' && <><h2>API reference</h2><p>Use GET /v1/models to list aliases available to your key. POST /v1/chat/completions supports text messages and an optional output token limit.</p><CodeBlock code={curl} /></>}
        {topic === 'routing' && <><h2>Model routing</h2><p>Set the model to an alias returned by GET /v1/models. The operator controls enabled provider mappings.</p></>}
        {topic === 'errors' && <><h2>Errors and limits</h2><p>401 indicates a missing or invalid API key. 402 indicates insufficient credits. 429 indicates a rate limit. If a request is marked needs_review, check its usage record before submitting another request.</p></>}
        {extra && <><h2>{extra.title}</h2><p>{extra.body}</p></>}
      </article>
    </div>
  </>
}

function Playground({ initialModel }: { initialModel: string }) {
  const [model, setModel] = useState(initialModel || models[0].id)
  const [prompt, setPrompt] = useState(examplePrompt)
  const [tokens, setTokens] = useState('1024')
  const [temperature, setTemperature] = useState('0.7')
  const [mode, setMode] = useState('example')
  const [key, setKey] = useState('')
  const [alias, setAlias] = useState('')
  const [response, setResponse] = useState({ meta: 'Sample response · 425 ms · 34 tokens', body: exampleResponse })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<{ key: string; body: string; id: string } | null>(null)
  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!prompt.trim()) { setError('Enter a prompt.'); return }
    if (mode === 'example') {
      setResponse({ meta: 'Simulated response · ' + (models.find((item) => item.id === model)?.name ?? model),
        body: prompt.trim() === examplePrompt ? exampleResponse : `Sample reply for “${prompt.trim().slice(0, 160)}”. Switch to Live to generate a model response.` })
      return
    }
    setBusy(true)
    setResponse({ meta: '', body: '' })
    const body = JSON.stringify({ model: alias.trim(), messages: [{ role: 'user', content: prompt.trim() }], max_completion_tokens: Number(tokens) })
    const credential = key.trim()
    const attempt = pending.current?.key === credential && pending.current.body === body
      ? pending.current : { key: credential, body, id: crypto.randomUUID() }
    pending.current = attempt
    try {
      const started = performance.now()
      const result = await fetch(apiURL('/v1/chat/completions'), {
        method: 'POST', signal: AbortSignal.timeout(45_000), cache: 'no-store', redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json', 'Idempotency-Key': attempt.id },
        body,
      })
      const payload = await result.json()
      if (!result.ok) {
        const retryCodes = ['request_in_progress', 'needs_review', 'replay_unavailable']
        if (result.status < 500 && !retryCodes.includes(payload.error?.code)) pending.current = null
        setError(payload.error?.message ?? 'Gateway request failed.')
        return
      }
      pending.current = null
      setResponse({ meta: `200 OK · ${Math.round(performance.now() - started)} ms · ${payload.usage?.total_tokens ?? '–'} tokens${result.headers.get('X-Alvaera-AI-Mode') === 'stub' ? ' · Simulation' : ''}`, body: payload.choices?.[0]?.message?.content ?? 'No response text returned.' })
    } catch {
      setError('The gateway did not return a response. Check request activity before sending again.')
    } finally {
      setBusy(false)
    }
  }
  return <>
    <PageHeading eyebrow="API workbench" title="Playground" description="Test a prompt and inspect the raw response before writing code." />
    <form className="playground-grid" onSubmit={(event) => void run(event)}>
      <Card className="form-stack"><h2>Parameters</h2>
        {mode === 'example' ? <>
          <label className="parameter-field"><span>Model</span><select value={model} onChange={(event) => setModel(event.target.value)}>{models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="parameter-field"><span>Provider</span><select><option>Auto-route</option></select></label>
          <label className="parameter-field"><span>Temperature</span><input type="number" min="0" max="2" step="0.1" value={temperature} onChange={(event) => setTemperature(event.target.value)} required /></label>
        </> : <>
          <label className="parameter-field"><span>Model alias</span><input value={alias} onChange={(event) => setAlias(event.target.value)} required maxLength={128} /></label>
          <label className="parameter-field"><span>API key</span><input type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} required /></label>
        </>}
        <label className="parameter-field"><span>Max output tokens</span><input type="number" min="1" step="1" max="2147483647" value={tokens} onChange={(event) => setTokens(event.target.value)} required /></label>
      </Card>
      <Card className="form-stack">
        <div className="section-heading"><h2><label htmlFor="prompt">Prompt</label></h2>
          <select className="list-select" aria-label="Request mode" value={mode} disabled={busy} onChange={(event) => {
            setMode(event.target.value)
            setKey('')
            setError('')
            setResponse({ meta: '', body: '' })
          }}><option value="example">Sample</option><option value="live">Live</option></select>
        </div>
        <textarea className="gateway-control" id="prompt" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} required />
        <div><Button type="submit" disabled={busy}>{busy ? 'Running…' : 'Run request'}</Button></div>
        <h2>Response</h2>
        <div className="playground-response" aria-live="polite">{response.meta && <p className="mono-label text-success">{response.meta}</p>}
          {error ? <p className="text-destructive" role="alert">{error}</p> : <p>{response.body || (busy ? 'Waiting for the gateway…' : 'Run a request to see its response.')}</p>}
        </div>
      </Card>
    </form>
  </>
}

function SystemStatus() {
  const [health, setHealth] = useState('Checking')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetch(apiURL('/readyz'), { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then((result) => { if (!controller.signal.aborted) setHealth(result.ok && result.headers.get('Content-Type')?.includes('application/json') ? 'Operational' : 'Unavailable') })
      .catch(() => { if (!controller.signal.aborted) setHealth('Unavailable') })
    return () => controller.abort()
  }, [revision])
  return <>
    <PageHeading eyebrow="AlvaeraRouter status" title="System status" description="Live service availability and incident history for the AI Gateway." />
    <div className="gateway-notice" role="status"><CircleCheck size={20} aria-hidden /><strong>{health === 'Operational' ? 'Core service ready' : 'Core service · ' + health}</strong><Button variant="ghost" onClick={() => { setHealth('Checking'); setRevision(revision + 1) }}>Refresh</Button></div>
    <Card className="availability"><h2>Service availability</h2>
      <dl>{['Core API readiness', 'Model catalog', 'Billing API', 'Provider network'].map((service, index) => <div key={service}><dt>{service}</dt><dd><Status tone={index === 0 && health === 'Operational' ? 'success' : 'neutral'}>{index === 0 ? health : 'Unreported'}</Status></dd></div>)}</dl>
    </Card>
    <Card className="incident"><p className="eyebrow">Example incident · Jun 18 · 14:30 UTC</p><h2>Elevated rate limits on one provider</h2><p>Traffic is routed to alternatives while the provider investigates. No action is required for applications with fallback enabled.</p></Card>
  </>
}

export function PublicPages({ path, params, signedIn }: { path: string; params: URLSearchParams; signedIn: boolean }) {
  const model = models.find((item) => path === '/models/' + item.id)
  const topic = params.get('topic') ?? 'quickstart'
  const knownTopic = docsTopics.some(([key]) => key === topic) || Object.hasOwn(supplemental, topic)
  let content
  if (model) content = <ModelDetail model={model} />
  else switch (path) {
    case '/': content = <Landing signedIn={signedIn} />; break
    case '/models': content = <Marketplace key={params.get('provider')} initialProvider={params.get('provider') ?? ''} />; break
    case '/providers': content = <Providers />; break
    case '/pricing': content = <Pricing signedIn={signedIn} />; break
    case '/docs': content = <Docs topic={knownTopic ? topic : 'quickstart'} />; break
    case '/playground': content = <Playground key={params.get('model')} initialModel={models.some((item) => item.id === params.get('model')) ? params.get('model') ?? '' : ''} />; break
    case '/status': content = <SystemStatus />; break
    default: content = <><PageHeading eyebrow="AlvaeraRouter" title="Page unavailable" description="The page may have moved." /><LinkButton to="/">Go to homepage</LinkButton></>
  }
  return <><PublicHeader path={path} signedIn={signedIn} /><main className={'public-content ' + (path === '/' ? 'landing-content' : '')} id="main-content">
    {content}
    <div className={path === '/docs' || model ? 'detail-footer' : undefined}><PublicFooter /></div>
  </main></>
}
