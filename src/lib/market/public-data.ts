import { apiOrigin, localApi } from '../auth/client'

// Cacheable public GETs served by the data CDN. Keep this list equal to the edge allowlist:
// the CDN answers every other path with 403, so member, admin, auth, stream, site-status,
// no-store and revalidated reads always go to the API host.
const cdnRoutes = [
  /^\/instruments$/,
  /^\/instruments\/[^/]+\/(?:markets|reference-bars|candles)$/,
  /^\/sources$/,
  /^\/macro\/series$/,
  /^\/macro\/series\/[^/]+\/observations(?:\/[^/]+\/revisions)?$/,
  /^\/macro\/snapshot$/,
  /^\/releases(?:\/[^/]+(?:\/revisions)?)?$/,
  /^\/fx\/reference-rates(?:\/[^/]+\/observations)?$/,
  /^\/competitions(?:\/[^/]+(?:\/(?:schedule|spot-products))?)?$/,
  /^\/market-display\/domestic-krw\/quotes$/,
  /^\/market-display\/day-lines$/,
  /^\/news\/[\da-f-]{36}$/,
]
// A slow or failing edge sends this tab back to the API host for a while.
const cdnTimeoutMs = 5_000
const fallbackMs = 5 * 60_000
const fallbackKey = 'orne:data-cdn:fallback-until'

function httpsOrigin(value: string | undefined): string | null {
  if (!value?.trim()) return null
  try {
    const parsed = new URL(value.trim())
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || !['', '/'].includes(parsed.pathname)) return null
    return parsed.origin
  } catch { return null }
}

const productionApi = 'https://api.xn--950bq1nn2k.kr'
const productionData = 'https://data.xn--950bq1nn2k.kr'
const configured = import.meta.env.VITE_PUBLIC_DATA_BASE_URL?.trim()
// On by default for the production API host. 'off' turns it off; an https origin replaces it.
// Answers to the developer key belong to one person, so that page never reads the shared copies.
const dataOrigin = localApi || configured === 'off' ? null
  : configured ? httpsOrigin(configured)
    : apiOrigin === productionApi ? productionData : null
let fallbackUntil = 0

function readFallback() {
  try { return Number(sessionStorage.getItem(fallbackKey)) || 0 } catch { return 0 }
}

function fallBack() {
  fallbackUntil = Date.now() + fallbackMs
  try { sessionStorage.setItem(fallbackKey, String(fallbackUntil)) } catch { /* memory only */ }
}

function cdnPath(path: string): boolean {
  return cdnRoutes.some(route => route.test(path.split('?')[0] ?? path))
}

function cdnActive(base: string | null, path: string) {
  if (!dataOrigin || base !== apiOrigin || !cdnPath(path)) return false
  if (!fallbackUntil) fallbackUntil = readFallback()
  return fallbackUntil <= Date.now()
}

// 403 is the edge refusing the path, 5xx the edge or origin failing. Other answers (404, 429 with
// the viewer's own budget, 503 maintenance via the API) are the API's and pass through as they are.
function edgeFailure(response: Response) {
  return response.status === 403 || (response.status >= 500 && !response.headers.has('Retry-After'))
}

function queryKey(part: string) {
  const name = part.split('=', 1)[0] ?? ''
  try { return decodeURIComponent(name.replace(/\+/g, ' ')) } catch { return name }
}

/**
 * Orders query parameters by name so every caller sends one URL per request. The CDN keys on
 * the query exactly as received. The sort is stable (repeated names keep their order) and the
 * original encoding is kept.
 */
export function canonicalQuery(path: string): string {
  const mark = path.indexOf('?')
  if (mark < 0) return path
  const parts = path.slice(mark + 1).split('&').filter(Boolean)
  const sorted = parts.map((part, index) => ({ part, key: queryKey(part), index }))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.index - b.index)
    .map(entry => entry.part)
  return sorted.length ? `${path.slice(0, mark)}?${sorted.join('&')}` : path.slice(0, mark)
}

// Public reads never carry member credentials: shared caches would otherwise split or refuse them.
function publicInit(init: RequestInit): RequestInit {
  const headers = new Headers(init.headers)
  headers.delete('Authorization')
  headers.delete('Cookie')
  return { ...init, headers, credentials: 'omit' }
}

/** Fetches `/api/v1${path}` from the data CDN when allowed, otherwise or on failure from `base`. */
export async function publicFetch(base: string | null, requestPath: string, requestInit: RequestInit = {}): Promise<Response> {
  const path = canonicalQuery(requestPath)
  const init = publicInit(requestInit)
  if (cdnActive(base, path)) {
    const timeout = AbortSignal.timeout(cdnTimeoutMs)
    try {
      const response = await fetch(`${dataOrigin}/api/v1${path}`, { ...init, signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout })
      if (!edgeFailure(response)) return response
      void response.body?.cancel().catch(() => {})
    } catch (error) {
      if (init.signal?.aborted) throw error
    }
    fallBack()
  }
  return fetch(`${base}/api/v1${path}`, init)
}
