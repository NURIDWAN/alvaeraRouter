import { Layers } from 'lucide-react'
import deepseek from '@/assets/deepseek.png'
import openai from '@/assets/openai.png'

export function ProviderLogo({ name }: { name: string }) {
  if (name === 'Anthropic') return <span className="provider-logo anthropic-logo" aria-hidden>AI</span>
  if (name === 'DeepSeek') return <img alt="" src={deepseek} className="provider-logo deepseek-logo" />
  if (name === 'OpenAI') return <img alt="" src={openai} className="provider-logo openai-logo" />
  return <Layers aria-hidden className="provider-logo" strokeWidth={2} />
}
