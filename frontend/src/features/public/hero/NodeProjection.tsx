import { useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, Vector3, type Group } from 'three'
import { aiModels } from './orbits'
import type { ModelElements } from './ModelBadges'
import type { OrbitalFrame } from './sceneFrame'

export function NodeProjection({ elements, frame, network }: {
  elements: ModelElements
  frame: OrbitalFrame
  network: RefObject<Group | null>
}) {
  const point = useMemo(() => new Vector3(), [])
  const edge = useMemo(() => new Vector3(), [])

  useFrame(({ camera, size }) => {
    const group = network.current
    if (!group) return
    group.updateWorldMatrix(true, false)

    frame.nodes.forEach(({ position, signal }, index) => {
      const element = elements.current[index]
      if (!element) return

      point.copy(position).applyMatrix4(group.matrixWorld)
      edge.copy(point)
      edge.x += aiModels[index].size * group.scale.x * 0.245
      point.project(camera)
      edge.project(camera)

      const x = (point.x + 1) * size.width / 2
      const y = (1 - point.y) * size.height / 2
      const scale = MathUtils.clamp(Math.abs(edge.x - point.x) * size.width / 48, 0.65, 1.36)
      element.style.setProperty('--node-x', Math.round(x) + 'px')
      element.style.setProperty('--node-y', Math.round(y) + 'px')
      element.style.setProperty('--node-scale', scale.toFixed(2))
      element.style.setProperty('--node-shade', x < size.width * 0.12 ? '.72' : '1')

      const side = x > size.width * 0.80 ? 'end' : x < size.width * 0.20 ? 'start' : ''
      const active = signal > 0.46 ? 'true' : 'false'
      if (element.dataset.edge !== side) element.dataset.edge = side
      if (element.dataset.active !== active) element.dataset.active = active
      element.style.zIndex = String(Math.round((1 - point.z) * 100))
    })
  })

  return null
}
