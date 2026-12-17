import { useEffect, useState } from 'react'

export function href(path: string) {
  return path === '/' ? '#/' : '#' + path
}

export function navigate(path: string) {
  window.location.hash = href(path)
}

export function useRoute() {
  const read = () => window.location.hash.slice(1) || '/'
  const [location, setLocation] = useState(read)
  useEffect(() => {
    const onChange = () => setLocation(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const [path, query] = location.split('?', 2)
  return { path, params: new URLSearchParams(query) }
}
