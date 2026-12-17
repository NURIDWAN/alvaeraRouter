import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { colors, orbits } from './orbits'
import type { OrbitalFrame } from './sceneFrame'

export function OrbitalRing({ index, segments, frame }: { index: number; segments: number; frame: OrbitalFrame }) {
  const group = useRef<Group>(null)
  const { radius, flatten, opacity } = orbits[index]
  const vertices = useMemo(() => new Float32Array(Array.from({ length: segments }, (_, vertex) => {
    const angle = vertex / segments * Math.PI * 2
    return [Math.cos(angle) * radius, Math.sin(angle) * radius * flatten, 0]
  }).flat()), [flatten, radius, segments])

  useFrame(() => {
    group.current?.rotation.copy(frame.angles[index])
  })

  return <group ref={group}>
    <lineLoop>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[vertices, 3]} /></bufferGeometry>
      <lineBasicMaterial color={colors.orbit} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </lineLoop>
  </group>
}
