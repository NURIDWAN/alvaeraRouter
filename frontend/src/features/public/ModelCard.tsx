import { ProviderLogo } from '@/components/gateway/ProviderLogo'
import { href } from '@/lib/routes'
import { type CatalogModel, usd } from './catalog'

export function ModelCard({ model }: { model: CatalogModel }) {
  return <a className="model-card gateway-panel" href={href('/models/' + model.id)}>
    <div className="model-card-title"><ProviderLogo name={model.provider} /><div><h2>{model.name}</h2><p>{model.provider.toLowerCase()} / text</p></div></div>
    <p className="model-description">{model.description}</p>
    <div className="model-meta"><span>{model.context} context</span><span>{usd(model.input)} / 1M input</span></div>
  </a>
}
