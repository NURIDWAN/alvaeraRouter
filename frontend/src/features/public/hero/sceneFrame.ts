import { Euler, Vector3 } from 'three'
import { aiModels, orbits } from './orbits'

export function createOrbitalFrame() {
  return {
    time: 0,
    angles: orbits.map(({ tilt }) => new Euler(...tilt)),
    nodes: aiModels.map(() => ({ position: new Vector3(), packet: 0, signal: 0 })),
  }
}

export type OrbitalFrame = ReturnType<typeof createOrbitalFrame>

export function updateOrbitalFrame(frame: OrbitalFrame, delta: number) {
  frame.time += Math.min(delta, 0.06)
  const { angles, nodes, time } = frame

  orbits.forEach(({ tilt }, index) => {
    angles[index].set(
      tilt[0] + Math.sin(time * 0.29 + index) * 0.055,
      tilt[1] + Math.sin(time * 0.21 + index) * 0.095,
      tilt[2] + Math.sin(time * 0.19 + index) * 0.08,
    )
  })

  aiModels.forEach(({ ring, phase }, index) => {
    const { radius, flatten, drift } = orbits[ring]
    const angle = phase + time * drift
    const node = nodes[index]
    node.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius * flatten, Math.sin(time * 0.69 + index) * 0.095).applyEuler(angles[ring])

    // Stagger the example requests without querying production traffic.
    const cycle = ((time + index * 1.11 + 0.43) / 7.3) % 1
    node.packet = cycle * 3.7
    node.signal = Math.max(0, 1 - Math.abs(node.packet - 0.13) / 0.19)
  })
}

export function packetPath(position: Vector3, progress: number, index: number, target: Vector3) {
  const distance = position.length()
  const edge = 0.87 / distance
  const curve = Math.sin(progress * Math.PI) * (index % 2 ? 0.26 : -0.26)
  target.copy(position).multiplyScalar(1 - progress * (1 - edge))
  target.x -= position.y / distance * curve
  target.y += position.x / distance * curve
  target.z += Math.sin(progress * Math.PI) * 0.19
  return target
}
