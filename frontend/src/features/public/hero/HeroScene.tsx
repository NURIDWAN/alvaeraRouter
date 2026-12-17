import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createRoot, extend, useFrame, useThree, type ReconcilerRoot } from '@react-three/fiber'
import {
  BufferAttribute, BufferGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight,
  InstancedMesh, LineBasicMaterial, LineLoop, LineSegments, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Points, PointsMaterial, SphereGeometry, TorusGeometry, WebGLRenderer,
} from 'three'
import { AIModelNodes } from './AIModelNode'
import { ConnectionLines } from './ConnectionLines'
import { AmbientParticles, DataParticles } from './DataParticles'
import { GatewayCore } from './GatewayCore'
import type { ModelElements, ModelHighlight } from './ModelBadges'
import { NodeProjection } from './NodeProjection'
import { OrbitalRing } from './OrbitalRing'
import { SceneBoundary } from './SceneBoundary'
import { SceneLighting } from './SceneLighting'
import { orbits, treatments, type SceneQuality } from './orbits'
import { createOrbitalFrame, updateOrbitalFrame } from './sceneFrame'

extend({
  BufferAttribute, BufferGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight,
  InstancedMesh, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Points, PointsMaterial, SphereGeometry, TorusGeometry,
})

type Pointer = RefObject<{ x: number; y: number }>
type RendererRoot = ReconcilerRoot<HTMLCanvasElement>
const camera = { position: [0, 0, 11.0] as [number, number, number], fov: 37, near: 0.1, far: 28 }

type Props = {
  quality: SceneQuality
  running: boolean
  pointer: Pointer
  elements: ModelElements
  highlight: ModelHighlight
  onReady: () => void
  onUnavailable: () => void
}

function Playback({ running, fps }: { running: boolean; fps: number }) {
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    if (!running || fps === 60) return
    const timer = window.setInterval(() => invalidate(), 1000 / fps)
    invalidate()
    return () => window.clearInterval(timer)
  }, [fps, invalidate, running])

  return null
}

function NetworkScene({ quality, running, pointer, elements, highlight, onReady }: Omit<Props, 'onUnavailable'>) {
  const frame = useMemo(() => createOrbitalFrame(), [])
  const group = useRef<Group>(null)
  const firstFrame = useRef(true)
  const settings = treatments[quality]

  useFrame(({ size, camera: view }, delta) => {
    updateOrbitalFrame(frame, running ? delta : 0)
    if (group.current) {
      group.current.scale.setScalar(MathUtils.clamp(size.width / size.height * (quality === 'mobile' ? 0.75 : 0.80), 0.69, 1.07))
    }
    if (running && group.current) {
      const time = Math.min(delta, 0.06)
      view.position.z = 11 + Math.sin(frame.time * 0.23) * 0.14
      view.updateMatrixWorld()
      group.current.rotation.y = MathUtils.damp(group.current.rotation.y, pointer.current.x * 0.16 + Math.sin(frame.time * 0.24) * 0.035, 3, time)
      group.current.rotation.x = MathUtils.damp(group.current.rotation.x, pointer.current.y * 0.11, 3, time)
      group.current.position.x = MathUtils.damp(group.current.position.x, pointer.current.x * 0.22, 3, time)
    }
    if (firstFrame.current) {
      firstFrame.current = false
      onReady()
    }
  }, -2)

  return <>
    <Playback running={running} fps={settings.fps} />
    <SceneLighting reflectorSize={settings.reflectorSize} />
    <group ref={group}>
      <AmbientParticles count={settings.particles} frame={frame} />
      {orbits.slice(0, settings.orbitCount).map((_, index) => <OrbitalRing key={index} index={index} segments={settings.orbitSegments} frame={frame} />)}
      <ConnectionLines frame={frame} />
      <DataParticles frame={frame} trail={settings.packetTrail} />
      <GatewayCore frame={frame} />
      <AIModelNodes frame={frame} highlight={highlight} />
    </group>
    <NodeProjection elements={elements} frame={frame} network={group} />
  </>
}

export default function HeroScene({ quality, running, pointer, highlight, elements, onReady, onUnavailable }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [root, setRoot] = useState<RendererRoot | null>(null)
  const store = useRef<ReturnType<RendererRoot['render']> | null>(null)

  useEffect(() => {
    const element = canvas.current
    const stage = element?.parentElement
    if (!element || !stage) return

    let cancelled = false
    let renderer: RendererRoot | undefined
    const resize = new ResizeObserver(() => {
      if (cancelled || !store.current) return
      const { width, height, top, left } = stage.getBoundingClientRect()
      store.current.getState().setSize(width, height, top, left)
    })

    // Defer the allocation until after React's development effect replay.
    queueMicrotask(() => {
      if (cancelled) return
      const options = { alpha: true, antialias: window.matchMedia('(min-width: 48rem)').matches, powerPreference: 'low-power' as const }
      const context = element.getContext('webgl2', options)
      if (!(context instanceof WebGL2RenderingContext)) {
        onUnavailable()
        return
      }
      renderer = createRoot(element)
      const current = renderer
      void current.configure({
        gl: (defaults) => new WebGLRenderer({ ...defaults, ...options, canvas: element, context }),
        camera,
        dpr: 1,
        frameloop: 'demand',
      }).then(() => {
        if (cancelled) return
        resize.observe(stage)
        setRoot(current)
      }).catch(() => { if (!cancelled) onUnavailable() })
    })

    element.addEventListener('webglcontextlost', onUnavailable)
    return () => {
      cancelled = true
      resize.disconnect()
      element.removeEventListener('webglcontextlost', onUnavailable)
      renderer?.unmount()
      store.current = null
    }
  }, [onUnavailable])

  useEffect(() => {
    if (!root) return
    let cancelled = false
    void root.configure({
      camera,
      dpr: [1, treatments[quality].dpr],
      frameloop: running && quality === 'desktop' ? 'always' : 'demand',
    }).then(() => {
      if (cancelled) return
      store.current = root.render(<SceneBoundary onUnavailable={onUnavailable}>
        <NetworkScene quality={quality} running={running} pointer={pointer} onReady={onReady} highlight={highlight} elements={elements} />
      </SceneBoundary>)
    }).catch(() => { if (!cancelled) onUnavailable() })
    return () => { cancelled = true }
  }, [elements, highlight, onReady, onUnavailable, pointer, quality, root, running])

  return <canvas ref={canvas} />
}
