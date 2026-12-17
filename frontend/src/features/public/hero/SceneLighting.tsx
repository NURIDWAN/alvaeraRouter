import { useEffect, useMemo } from 'react'
import { DataTexture, EquirectangularReflectionMapping, SRGBColorSpace } from 'three'
import { colors } from './orbits'

function studioReflection(width: number) {
  const height = width / 2
  const bytes = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const u = column / width
      const v = row / height
      const ceiling = 92 * Math.exp(-((v - 0.25) ** 2) / 0.034)
      const softbox = 152 * Math.exp(-((u - 0.22) ** 2) / 0.022 - ((v - 0.36) ** 2) / 0.025)
      const rim = 105 * Math.exp(-((u - 0.73) ** 2) / 0.026 - ((v - 0.54) ** 2) / 0.049)
      const offset = (row * width + column) * 4
      bytes[offset] = Math.min(255, 28 + ceiling + softbox + rim * 0.63)
      bytes[offset + 1] = Math.min(255, 33 + ceiling + softbox + rim * 0.88)
      bytes[offset + 2] = Math.min(255, 34 + ceiling + softbox + rim)
      bytes[offset + 3] = 255
    }
  }
  const texture = new DataTexture(bytes, width, height)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export function SceneLighting({ reflectorSize }: { reflectorSize: number }) {
  const reflection = useMemo(() => studioReflection(reflectorSize * 2), [reflectorSize])
  useEffect(() => () => reflection.dispose(), [reflection])

  return <>
    <primitive object={reflection} attach="environment" />
    <hemisphereLight args={[colors.white, '#1e271f', 0.86]} />
    <directionalLight color={colors.white} intensity={2.45} position={[-3.6, 4.5, 5.8]} />
    <directionalLight color={colors.cool} intensity={0.66} position={[4.2, -1.4, 6]} />
    <directionalLight color={colors.lime} intensity={0.43} position={[4.6, 2.2, -4.1]} />
  </>
}
