import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DataTexture, ExtrudeGeometry, LinearFilter, RepeatWrapping, type Group, type MeshStandardMaterial } from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import mark from '@/assets/alvaera-mark.svg?raw'
import type { OrbitalFrame } from './sceneFrame'

function extrudeMark() {
  const { paths } = new SVGLoader().parse(mark)
  const shapes = paths.flatMap((path) => path.toShapes())
  const geometry = new ExtrudeGeometry(shapes, {
    depth: 51,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 7,
    bevelSize: 3.4,
    bevelOffset: -3.4,
    bevelSegments: 3,
    curveSegments: 14,
  })

  geometry.center()
  geometry.rotateX(Math.PI)
  geometry.computeBoundingBox()
  const bounds = geometry.boundingBox!
  const scale = 3.04 / (bounds.max.x - bounds.min.x)
  geometry.scale(scale, scale, scale)

  const coordinates = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  for (let index = 0; index < coordinates.count; index++) {
    uv.setXY(index, coordinates.getX(index) / 3.04 + 0.5, coordinates.getY(index) / 2.2 + 0.5)
  }

  return geometry
}

function brushedTitanium() {
  const width = 16
  const height = 224
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const variation = (Math.sin(y * 17.135) + Math.sin(y * 5.39 + x * 0.20)) * 12
      const grain = 189 + Math.round(variation)
      const index = (y * width + x) * 4
      pixels.set([grain, grain, grain, 255], index)
    }
  }
  const texture = new DataTexture(pixels, width, height)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function GatewayCore({ frame }: { frame: OrbitalFrame }) {
  const core = useRef<Group>(null)
  const titanium = useRef<MeshStandardMaterial>(null)
  const geometry = useMemo(() => extrudeMark(), [])
  const grain = useMemo(() => brushedTitanium(), [])

  useEffect(() => () => {
    geometry.dispose()
    grain.dispose()
  }, [geometry, grain])

  useFrame(() => {
    const { time, nodes } = frame
    if (core.current) {
      core.current.rotation.set(0.16 + Math.sin(time * 0.19) * 0.085, -0.35 + Math.sin(time * 0.21) * 0.24, -0.045 + Math.sin(time * 0.16) * 0.055)
      core.current.position.y = Math.sin(time * 0.61) * 0.079
    }
    if (titanium.current) {
      const arrivals = nodes.reduce((signal, node) => Math.max(signal, Math.max(0, 1 - Math.abs(node.packet - 0.93) * 11)), 0)
      titanium.current.emissiveIntensity = 0.019 + arrivals * 0.059
    }
  })

  return <group ref={core} rotation={[0.16, -0.35, -0.045]}>
    <mesh geometry={geometry}>
      <meshStandardMaterial ref={titanium} color="#9ea3a9" metalness={0.90} roughness={0.48} roughnessMap={grain} emissive="#b0c276" emissiveIntensity={0.019} />
    </mesh>
  </group>
}
