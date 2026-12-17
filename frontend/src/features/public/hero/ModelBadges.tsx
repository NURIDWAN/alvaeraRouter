import { useState, type CSSProperties, type RefObject } from 'react'
import openai from '@/assets/openai.png'
import deepseek from '@/assets/deepseek.png'
import claude from '@/assets/models/claude.webp?no-inline'
import gemini from '@/assets/models/gemini.webp?no-inline'
import meta from '@/assets/models/meta.webp?no-inline'
import qwen from '@/assets/models/qwen.webp?no-inline'
import mistral from '@/assets/models/mistral.webp?no-inline'
import grok from '@/assets/models/grok.webp?no-inline'
import { aiModels } from './orbits'

const assets = { GPT: openai, Claude: claude, Gemini: gemini, DeepSeek: deepseek, Llama: meta, Qwen: qwen, Mistral: mistral, Grok: grok }

export type ModelElements = RefObject<(HTMLButtonElement | null)[]>
export type ModelHighlight = RefObject<number | null>

export function ModelBadges({ elements, highlight: highlightRef, pinned, onPin }: {
  elements: ModelElements
  highlight: ModelHighlight
  pinned: number | null
  onPin: (index: number | null) => void
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const current = pinned ?? focused ?? hovered

  function hover(index: number | null) {
    setHovered(index)
    highlightRef.current = pinned ?? focused ?? index
  }

  function focus(index: number | null) {
    setFocused(index)
    highlightRef.current = pinned ?? index ?? hovered
  }

  function pin(index: number | null) {
    onPin(index)
    highlightRef.current = index ?? focused ?? hovered
  }

  return <div className="orbital-node-layer" role="group" aria-label="Illustrated model families">
    {aiModels.map(({ name, provider, preview: [x, y] }, index) => (
      <button type="button" key={name} className="orbital-node"
        ref={(node) => { elements.current[index] = node }}
        style={{ '--preview-x': x + '%', '--preview-y': y + '%', '--node-logo': `url("${assets[name]}")` } as CSSProperties}
        aria-label={`${name}, ${provider}`} aria-pressed={pinned === index}
        data-revealed={current === index} data-preview-edge={x > 74 ? 'end' : x < 26 ? 'start' : undefined}
        onPointerEnter={(event) => { if (event.pointerType !== 'touch') hover(index) }}
        onPointerLeave={() => hover(null)}
        onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) focus(index) }}
        onBlur={() => focus(null)}
        onClick={() => pin(pinned === index ? null : index)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          setHovered(null)
          setFocused(null)
          onPin(null)
          highlightRef.current = null
        }}
      >
        <span className="orbital-node-face" aria-hidden><span className="orbital-node-logo" /></span>
        <span className="orbital-node-information" aria-hidden><strong>{name}</strong><small>{provider}</small></span>
      </button>
    ))}
  </div>
}
