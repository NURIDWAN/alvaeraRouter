import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Pause, Play } from 'lucide-react'
import { useAnimate } from 'framer-motion/mini'
import { LinkButton } from '@/components/gateway/Surface'
import { ProviderLogo } from '@/components/gateway/ProviderLogo'
import { HeroFallback } from './HeroFallback'
import { ModelBadges } from './ModelBadges'
import { SceneBoundary } from './SceneBoundary'
import { type SceneQuality } from './orbits'
import './hero.css'

const HeroScene = lazy(() => import('./HeroScene'))

type DeviceSettings = { quality: SceneQuality; reduced: boolean }

function deviceSettings(): DeviceSettings {
  const quality = window.matchMedia('(min-width: 64rem)').matches ? 'desktop'
    : window.matchMedia('(min-width: 48rem)').matches ? 'tablet' : 'mobile'
  return { quality, reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches }
}

function useDeviceSettings() {
  const [device, setDevice] = useState(deviceSettings)
  useEffect(() => {
    const queries = ['(min-width: 64rem)', '(min-width: 48rem)', '(prefers-reduced-motion: reduce)']
      .map((query) => window.matchMedia(query))
    const update = () => setDevice(deviceSettings())
    queries.forEach((query) => query.addEventListener('change', update))
    return () => queries.forEach((query) => query.removeEventListener('change', update))
  }, [])
  return device
}

function ExampleTrace({ playable, paused, onToggle }: { playable: boolean; paused: boolean; onToggle: () => void }) {
  return <section className="orbital-trace-section" aria-label="Route trace and animation settings">
    <div className="orbital-trace-controls">
      <span>Simulated routing</span>
      {playable && <button type="button" className="orbital-playback" aria-label={paused ? 'Resume orbital animation' : 'Pause orbital animation'}
        onClick={onToggle}>{paused ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}{paused ? 'Resume motion' : 'Pause motion'}</button>}
    </div>
    <details className="orbital-trace">
      <summary>
        <span>Live route trace</span>
        <span className="orbital-trace-example">Example</span>
        <ChevronDown size={15} aria-hidden />
      </summary>
      <div className="orbital-trace-content">
        <div className="trace-request"><code>POST /v1/chat/completions</code><small>policy: lowest_latency</small></div>
        {['DeepSeek', 'Anthropic', 'OpenAI'].map((name, index) => (
          <div className="trace-provider" key={name}>
            <ProviderLogo name={name} /><strong>{name}</strong>
            <small className={index === 0 ? 'text-primary' : ''}>{index === 0 ? '425ms / Active' : 'Standby'}</small>
          </div>
        ))}
      </div>
    </details>
  </section>
}

function HeroExperience({ quality, reduced, signedIn, sampleCount }: DeviceSettings & { signedIn: boolean; sampleCount: number }) {
  const stage = useRef<HTMLDivElement>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const elements = useRef<(HTMLButtonElement | null)[]>([])
  const highlight = useRef<number | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const [intersecting, setIntersecting] = useState(false)
  const [enteredView, setEnteredView] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  const [paused, setPaused] = useState(false)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [copy, animate] = useAnimate<HTMLDivElement>()
  const capable = !unavailable && !reduced && typeof window.WebGL2RenderingContext !== 'undefined'
  const visibleScene = capable && ready
  const running = intersecting && pageVisible && !paused
  const markReady = useCallback(() => setReady(true), [])
  const markUnavailable = useCallback(() => setUnavailable(true), [])

  useEffect(() => {
    if (!copy.current || reduced) return
    const elements = copy.current.querySelectorAll('[data-hero-entrance]')
    const animations = Array.from(elements, (element, index) => animate(element,
      { opacity: [0.76, 1], transform: ['translateY(9px)', 'translateY(0px)'] },
      { delay: index * 0.085, duration: 0.52, ease: [0.2, 0.7, 0.25, 1] },
    ))
    return () => animations.forEach((animation) => animation.cancel())
  }, [animate, copy, reduced])

  useEffect(() => {
    const target = stage.current
    if (!target || !capable) return
    const observer = new IntersectionObserver(([entry]) => {
      setIntersecting(entry.isIntersecting)
      if (entry.isIntersecting) setEnteredView(true)
    }, { threshold: 0.05 })
    observer.observe(target)
    return () => observer.disconnect()
  }, [capable])

  useEffect(() => {
    if (!capable) return
    const update = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [capable])

  return <>
    <section className="hero orbital-hero" aria-labelledby="page-title">
      <div className="orbital-copy" ref={copy}>
        <p className="eyebrow" data-hero-entrance>The unified inference gateway</p>
        <h1 id="page-title" data-hero-entrance>One API.<br />A world of models.</h1>
        <p className="orbital-description" data-hero-entrance>Route requests to leading AI models, switch providers without changing your code, and track every token in one workspace.</p>
        <div className="button-row" data-hero-entrance><LinkButton to={signedIn ? '/workspace/keys' : '/register'}>Get API key</LinkButton><LinkButton to="/models" outline>Explore models</LinkButton></div>
        <dl className="orbital-metrics" data-hero-entrance aria-label="Gateway and sample catalog">
          <div><dt>Gateway API</dt><dd>1</dd></div>
          <div><dt>Sample models</dt><dd>{sampleCount}</dd></div>
        </dl>
      </div>
      <figure className="orbital-stage" ref={stage} aria-label="AI model network with simulated API requests"
        data-quality={quality} data-visualization={visibleScene ? 'webgl' : 'static'} data-playing={visibleScene && running}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' || !running || !visibleScene) return
          const bounds = event.currentTarget.getBoundingClientRect()
          pointer.current.x = (event.clientX - bounds.left) / bounds.width * 2 - 1
          pointer.current.y = (event.clientY - bounds.top) / bounds.height * 2 - 1
        }}
        onPointerLeave={() => { pointer.current.x = 0; pointer.current.y = 0 }}
        onPointerDown={(event) => {
          if (pinned !== null && event.target instanceof Element && !event.target.closest('button')) {
            setPinned(null)
            highlight.current = null
          }
        }}
      >
        <HeroFallback hidden={visibleScene} />
        {capable && enteredView && <div className="orbital-canvas" data-ready={visibleScene} aria-hidden="true">
          <SceneBoundary onUnavailable={markUnavailable}>
            <Suspense fallback={null}>
              <HeroScene quality={quality} running={running} pointer={pointer} highlight={highlight} elements={elements} onReady={markReady} onUnavailable={markUnavailable} />
            </Suspense>
          </SceneBoundary>
        </div>}
        <ModelBadges elements={elements} highlight={highlight} pinned={pinned} onPin={setPinned} />
      </figure>
    </section>
    <ExampleTrace playable={visibleScene} paused={paused} onToggle={() => setPaused(!paused)} />
  </>
}

export function HeroSection({ signedIn, sampleCount }: { signedIn: boolean; sampleCount: number }) {
  const device = useDeviceSettings()
  return <HeroExperience key={device.reduced ? 'reduced' : 'animated'} {...device} signedIn={signedIn} sampleCount={sampleCount} />
}
