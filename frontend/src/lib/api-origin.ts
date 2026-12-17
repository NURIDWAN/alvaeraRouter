const productionDomains = ['alvaerarouter.biz.id', 'www.alvaerarouter.biz.id']
const apiOrigin = import.meta.env.VITE_DIRECT_API === 'true' && productionDomains.includes(window.location.hostname)
  ? 'https://api.alvaerarouter.biz.id'
  : ''

export function apiURL(path: string) {
  return apiOrigin + path
}
