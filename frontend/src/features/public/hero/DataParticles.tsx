import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Object3D, type InstancedMesh, type Points } from 'three'
import { aiModels, colors } from './orbits'
import { packetPath, type OrbitalFrame } from './sceneFrame'

export function DataParticles({ frame, trail }: { frame: OrbitalFrame; trail: number }) {
  const packets = useRef<InstancedMesh>(null)
  const instance = useMemo(() => new Object3D(), [])

  useFrame(() => {
    const mesh = packets.current
    if (!mesh) return
    frame.nodes.forEach(({ position, packet }, nodeIndex) => {
      for (let segment = 0; segment < trail; segment++) {
        const progress = packet - segment * 0.055
        const visible = progress > 0 && progress < 1
        const fade = visible ? Math.min(progress * 7, (1 - progress) * 7, 1) : 0
        packetPath(position, Math.max(0, Math.min(progress, 1)), nodeIndex, instance.position)
        instance.scale.setScalar(Math.max(0.001, fade * (1.35 - segment * 0.30)))
        instance.updateMatrix()
        mesh.setMatrixAt(nodeIndex * trail + segment, instance.matrix)
      }
    })
    mesh.instanceMatrix.needsUpdate = true
  })

  return <instancedMesh key={trail} ref={packets} args={[undefined, undefined, aiModels.length * trail]} frustumCulled={false}>
    <sphereGeometry args={[0.038, 8, 6]} />
    <meshBasicMaterial color="#d9ec9b" toneMapped={false} />
  </instancedMesh>
}

export function AmbientParticles({ count, frame }: { count: number; frame: OrbitalFrame }) {
  const cloud = useRef<Points>(null)
  const positions = useMemo(() => {
    const coordinates = new Float32Array(count * 3)
    const fraction = (value: number) => value - Math.floor(value)
    for (let index = 0; index < count; index++) {
      const cluster = index % 4
      const spread = cluster === 0 ? 10.8 : 3.5
      const center = cluster === 1 ? -3.3 : cluster === 2 ? 3.8 : 0.3
      coordinates[index * 3] = center + (fraction((index + 1) * 0.61803) - 0.5) * spread
      coordinates[index * 3 + 1] = (fraction((index + 1) * 0.41421) - 0.5) * (cluster ? 3.6 : 7.2) + (cluster === 3 ? 1.9 : 0)
      coordinates[index * 3 + 2] = fraction((index + 1) * 0.17939) * 4 - 2.8
    }
    return coordinates
  }, [count])

  useFrame(() => {
    if (cloud.current) cloud.current.rotation.z = Math.sin(frame.time * 0.11) * 0.08
  })

  return <points ref={cloud}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
    <pointsMaterial size={0.024} color={colors.steel} transparent opacity={0.43} depthWrite={false} toneMapped={false} />
  </points>
}
