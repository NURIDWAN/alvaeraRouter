import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3, type BufferAttribute } from 'three'
import { aiModels, colors } from './orbits'
import { packetPath, type OrbitalFrame } from './sceneFrame'

const segments = 9

export function ConnectionLines({ frame }: { frame: OrbitalFrame }) {
  const attribute = useRef<BufferAttribute>(null)
  const vertices = useMemo(() => new Float32Array(aiModels.length * segments * 6), [])
  const point = useMemo(() => new Vector3(), [])

  useFrame(() => {
    const buffer = attribute.current
    if (!buffer) return
    frame.nodes.forEach(({ position }, index) => {
      for (let piece = 0; piece < segments; piece++) {
        const vertex = (index * segments + piece) * 2
        packetPath(position, piece / segments, index, point)
        buffer.setXYZ(vertex, point.x, point.y, point.z)
        packetPath(position, (piece + 1) / segments, index, point)
        buffer.setXYZ(vertex + 1, point.x, point.y, point.z)
      }
    })
    buffer.needsUpdate = true
  })

  return <lineSegments frustumCulled={false}>
    <bufferGeometry><bufferAttribute ref={attribute} attach="attributes-position" args={[vertices, 3]} /></bufferGeometry>
    <lineBasicMaterial color={colors.orbit} transparent opacity={0.20} depthWrite={false} toneMapped={false} />
  </lineSegments>
}
