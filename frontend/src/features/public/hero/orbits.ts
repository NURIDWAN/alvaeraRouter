// Keep the three model orbits within the camera envelope and let the two empty paths extend outward.
export const orbits = [
  { radius: 3.35, flatten: 0.61, tilt: [-0.48, 0.20, -0.28], drift: 0.043, opacity: 0.46 },
  { radius: 3.55, flatten: 0.63, tilt: [0.49, -0.29, 0.43], drift: -0.030, opacity: 0.43 },
  { radius: 3.03, flatten: 0.81, tilt: [-0.55, 0.43, 0.12], drift: 0.036, opacity: 0.31 },
  { radius: 4.70, flatten: 0.43, tilt: [0.42, 0.26, -0.12], drift: 0.022, opacity: 0.21 },
  { radius: 4.08, flatten: 0.77, tilt: [-0.22, -0.52, 0.63], drift: -0.020, opacity: 0.19 },
] as const

export const aiModels = [
  { name: 'GPT', provider: 'OpenAI', ring: 0, phase: 2.08, size: 1.17, preview: [32, 22] },
  { name: 'Claude', provider: 'Anthropic', ring: 1, phase: 1.20, size: 0.97, preview: [65, 16] },
  { name: 'Gemini', provider: 'Google', ring: 2, phase: 0.37, size: 1.11, preview: [80, 35] },
  { name: 'DeepSeek', provider: 'DeepSeek', ring: 1, phase: 5.44, size: 1.13, preview: [87, 63] },
  { name: 'Llama', provider: 'Meta', ring: 2, phase: 4.90, size: 0.91, preview: [63, 80] },
  { name: 'Qwen', provider: 'Alibaba', ring: 0, phase: 4.17, size: 0.99, preview: [38, 77] },
  { name: 'Mistral', provider: 'Mistral AI', ring: 1, phase: 3.96, size: 1.02, preview: [16, 61] },
  { name: 'Grok', provider: 'xAI', ring: 2, phase: 2.98, size: 0.88, preview: [19, 40] },
] as const

export type SceneQuality = 'desktop' | 'tablet' | 'mobile'

export const treatments = {
  desktop: { dpr: 1.35, orbitCount: 5, orbitSegments: 112, particles: 76, packetTrail: 3, fps: 60, reflectorSize: 64 },
  tablet: { dpr: 1.15, orbitCount: 4, orbitSegments: 80, particles: 32, packetTrail: 2, fps: 40, reflectorSize: 32 },
  mobile: { dpr: 1, orbitCount: 3, orbitSegments: 56, particles: 14, packetTrail: 1, fps: 30, reflectorSize: 32 },
} as const

export const colors = {
  lime: '#c8ff00',
  steel: '#8aa19d',
  orbit: '#728c80',
  cool: '#b5c8d1',
  white: '#eef4ef',
}
