const backendTarget = process.env.API_PROXY_TARGET?.trim()

if (!backendTarget) {
  throw new Error('Set API_PROXY_TARGET to the HTTPS origin of the AlvaeraRouter backend.')
}

const backend = URL.canParse(backendTarget) ? new URL(backendTarget) : null
if (
  !backend ||
  backend.protocol !== 'https:' ||
  backend.username ||
  backend.password ||
  (backendTarget !== backend.origin && backendTarget !== `${backend.origin}/`)
) {
  throw new Error('API_PROXY_TARGET must be an HTTPS origin without credentials, a path, or a query.')
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: ['/api/v1/:path*', '/v1/:path*', '/readyz'].map((source) => ({
    source,
    destination: `${backend.origin}${source}`,
  })),
}
