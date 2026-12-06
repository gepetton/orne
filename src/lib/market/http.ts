import { apiOrigin } from '../auth/client'
import { retryAfterMs } from '../retry-after'
import { publicFetch } from './public-data'

export const marketOrigin = import.meta.env.DEV && import.meta.env.ORNE_MOBILE_PREVIEW ? window.location.origin : apiOrigin
const quoteBatch = '/instruments/reference-prices'
const quoteStream = quoteBatch + '/stream'

type Group = 'read' | 'history' | 'bulk' | 'stream'
type Scope = Group | 'quotes' | 'expensive' | 'all'
export class MarketRateLimitError extends Error {
  readonly retryAt: number
  constructor(status: number, retryAt: number) {
    super(`API_${status}`)
    this.retryAt = retryAt
  }
}

// Stored in the tab so remounts and background/foreground transitions obey the same deadline.
const pauses = new Map<Scope, MarketRateLimitError>()
const historyRoutes = [
  /^\/instruments\/[^/]+\/(?:bars|reference-bars|candles)$/,
  /^\/macro\/series\/[^/]+\/observations(?:\/[^/]+\/revisions)?$/,
  /^\/releases\/[^/]+\/revisions$/,
  /^\/fx\/reference-rates\/[^/]+\/observations$/,
  /^\/indices\/kospi-estimate\/history$/,
]

function scopes(path: string): Scope[] {
  const [route = path, query] = path.split('?')
  if (route === quoteStream) return ['stream', 'quotes', 'all']
  if (historyRoutes.some(pattern => pattern.test(route))) return ['history', 'expensive', 'all']
  if (route === quoteBatch || route === '/macro/snapshot') {
    const values = new URLSearchParams(query).getAll(route === quoteBatch ? 'item' : 'seriesId')
    const bulk = values.length > 1 || values.some(value => value.includes(','))
    const groups: Scope[] = bulk ? ['bulk', 'expensive', 'all'] : ['read', 'all']
    if (route === quoteBatch) groups.push('quotes')
    return groups
  }
  return ['read', 'all']
}

function activePause(groups: Scope[]) {
  const now = Date.now()
  let latest: MarketRateLimitError | undefined
  for (const group of groups) {
    const pause = pauses.get(group)
    if (!pause) continue
    if (pause.retryAt <= now) pauses.delete(group)
    else if (!latest || pause.retryAt > latest.retryAt) latest = pause
  }
  return latest
}

export function marketRetryDelay(path: string): number {
  const pause = activePause(scopes(path))
  return pause ? Math.min(2_147_483_647, Math.max(0, pause.retryAt - Date.now())) : 0
}

export async function marketResponse(path: string, init: RequestInit & { signal: AbortSignal }): Promise<Response> {
  init.signal.throwIfAborted()
  if (!marketOrigin) throw new Error('API_NOT_CONFIGURED')
  const groups = scopes(path)
  const paused = activePause(groups)
  if (paused) throw paused
  const response = await publicFetch(marketOrigin, path, init)
  if (response.ok) return response
  const now = Date.now()
  const delay = retryAfterMs(response.headers.get('Retry-After'), now)
  if (response.status !== 429 && !(response.status === 503 && delay !== undefined)) {
    void response.body?.cancel().catch(() => {})
    throw new Error(`API_${response.status}`)
  }
  let code: unknown
  if (/^application\/(?:problem\+)?json\b/i.test(response.headers.get('Content-Type') ?? '')) {
    const problem = await response.json().catch(() => null)
    code = problem?.code ?? problem?.detail
  } else {
    void response.body?.cancel().catch(() => {})
  }
  const affected = groups.slice(0, 1)
  if (code === 'REQUEST_BUDGET_UNAVAILABLE') affected.push('all')
  else if (code === 'READ_TOTAL_CAPACITY' && groups.includes('expensive')) affected.push('expensive')
  // An unclassified proxy/legacy quote refusal does not identify which quote transport is limited.
  else if (!code && response.status === 429 && groups.includes('quotes')) affected.push('quotes')
  const error = new MarketRateLimitError(response.status, now + (delay ?? 15_000))
  for (const scope of affected) {
    if ((pauses.get(scope)?.retryAt ?? 0) < error.retryAt) pauses.set(scope, error)
  }
  throw activePause(groups) ?? error
}

export async function marketGet<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await marketResponse(path, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
  return response.json() as Promise<T>
}
