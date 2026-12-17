import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MathUtils, Object3D, type InstancedMesh } from 'three'
import type { ModelHighlight } from './ModelBadges'
import { aiModels } from './orbits'
import type { OrbitalFrame } from './sceneFrame'

export function AIModelNodes({ frame, highlight }: { frame: OrbitalFrame; highlight: ModelHighlight }) {
  const badges = useRef<InstancedMesh>(null)
  const rims = useRef<InstancedMesh>(null)
  const pose = useMemo(() => new Object3D(), [])
  const tint = useMemo(() => new Color(), [])
  const idle = useMemo(() => new Color('#596e61'), [])
  const active = useMemo(() => new Color('#c1df87'), [])
  const levels = useMemo(() => new Float32Array(aiModels.length), [])

  useFrame((_, delta) => {
    const body = badges.current
    const border = rims.current
    if (!body || !border) return

    frame.nodes.forEach(({ position, signal }, index) => {
      const model = aiModels[index]
      const focus = highlight.current === index
      levels[index] = MathUtils.damp(levels[index], Math.max(signal * 0.65, focus ? 0.95 : 0), 7, Math.min(delta, 0.06))
      pose.position.copy(position)
      pose.rotation.set(Math.PI / 2 + Math.sin(frame.time * 0.40 + index) * 0.10, 0, 0)
      pose.scale.setScalar(model.size)
      pose.updateMatrix()
      body.setMatrixAt(index, pose.matrix)

      pose.position.z += 0.072 * model.size
      pose.rotation.x -= Math.PI / 2
      pose.updateMatrix()
      border.setMatrixAt(index, pose.matrix)
      border.setColorAt(index, tint.copy(idle).lerp(active, levels[index]))
    })

    body.instanceMatrix.needsUpdate = true
    border.instanceMatrix.needsUpdate = true
    if (border.instanceColor) border.instanceColor.needsUpdate = true
  })

  return <>
    <instancedMesh ref={badges} args={[undefined, undefined, aiModels.length]} frustumCulled={false}>
      <cylinderGeometry args={[0.226, 0.252, 0.136, 32]} />
      <meshStandardMaterial color="#364441" metalness={0.76} roughness={0.35} />
    </instancedMesh>
    <instancedMesh ref={rims} args={[undefined, undefined, aiModels.length]} frustumCulled={false}>
      <torusGeometry args={[0.224, 0.011, 5, 28]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  </>
}
