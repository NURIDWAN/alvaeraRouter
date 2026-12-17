const productionBackendOrigin = 'https://api.alvaerarouter.biz.id'
const backendTarget = process.env.API_PROXY_TARGET?.trim()
const backend = backendTarget && URL.canParse(backendTarget) ? new URL(backendTarget) : null
const validOverride = backend?.protocol === 'https:' &&
  (backendTarget === backend.origin || backendTarget === `${backend.origin}/`)
const backendOrigin = validOverride ? backend.origin : productionBackendOrigin

if (!validOverride) {
  console.warn('API_PROXY_TARGET is missing or invalid; using the AlvaeraRouter production API origin.')
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: ['/api/v1/:path*', '/v1/:path*', '/readyz'].map((source) => ({
    source,
    destination: `${backendOrigin}${source}`,
  })),
}
