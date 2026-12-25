import { retryAfterMs } from '../retry-after.js'
import { chatAreaOpen } from './chat-area.js'
import { parseSiteFeatures, type SiteFeatures } from './site-features.js'

const statusLifetimeMs = 2000
type SiteStatus = { maintenance: boolean; features?: SiteFeatures; chat?: boolean; failure?: number | 'network' | 'invalid'; retryMs?: number }
type CachedCheck = { origin: string; result: Promise<SiteStatus>; expiresAt: number }
let cached: CachedCheck | undefined

async function checkStatus(origin: string): Promise<SiteStatus> {
  let url: URL
  try {
    url = new URL('/api/v1/site-status', origin)
  } catch { return { maintenance: true, failure: 'invalid' } }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    return { maintenance: true, failure: 'invalid' }
  }
  let response: Response
  try {
    response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
  } catch {
    return { maintenance: true, failure: 'network' }
  }
  if (!response.ok) {
    const retryMs = response.status === 429 || response.status === 503 ? retryAfterMs(response.headers.get('Retry-After')) : undefined
    await response.body?.cancel().catch(() => {})
    return { maintenance: true, failure: response.status, retryMs }
  }
  try {
    const state = await response.json()
    if (typeof state?.maintenance === 'boolean') return { maintenance: state.maintenance, features: parseSiteFeatures(state.features), chat: chatAreaOpen(state) }
  } catch { /* A malformed or incomplete response keeps the service closed. */ }
  return { maintenance: true, failure: 'invalid' }
}

export function readSiteStatus(origin: string): Promise<SiteStatus> {
  if (cached?.origin === origin && Date.now() < cached.expiresAt) return cached.result
  // Only the pending request is shared until it completes. Expired open states are never served during refresh.
  const entry: CachedCheck = { origin, result: checkStatus(origin), expiresAt: Infinity }
  cached = entry
  void entry.result.then(state => { entry.expiresAt = Date.now() + Math.max(statusLifetimeMs, state.retryMs ?? 0) })
  return entry.result
}
