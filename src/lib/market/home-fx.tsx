import { useSyncExternalStore } from 'react'

import { marketFxViewMaxAgeMs, parseMarketFxView } from './market-fx-view-format'
import { fetchMarketView } from './fetch-market-view'

type HomeFx = {
  value: number | null
  observedAt: string | null
  weekend: boolean
  change: { percent: string; amount: string | null; baselineDate: string } | null
}
type LatestUsd = {
  result?: unknown
  base?: unknown
  rates?: { KRW?: unknown }
  effective_at?: { KRW?: unknown }
  sources?: { KRW?: unknown }
  stale?: { KRW?: unknown }
  market_session?: unknown
}

const url = 'https://api.exchangerate.dev/v1/latest/USD?symbols=KRW'
const interval = 15 * 60 * 1000
const marketViewRefreshLead = 5_000
const marketViewRetryInterval = 30_000
const unavailable: HomeFx = { value: null, observedAt: null, weekend: false, change: null }

function readRate(data: LatestUsd | null): HomeFx {
  const value = data?.rates?.KRW
  const observedAt = data?.effective_at?.KRW
  if (data?.result !== 'success' || data.base !== 'USD' ||
      data.sources?.KRW !== 'live' || data.stale?.KRW !== false ||
      typeof value !== 'number' || !Number.isFinite(value) || value <= 0 ||
      typeof observedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(observedAt)) return unavailable
  const time = Date.parse(observedAt)
  if (!Number.isFinite(time) || time > Date.now()) return unavailable
  const date = observedAt.slice(0, 10)
  if (!new Date(date).toISOString().startsWith(date)) return unavailable
  return { value, observedAt, weekend: data.market_session === 'weekend', change: null }
}

async function readMarketView(signal: AbortSignal) {
  try {
    const response = await fetchMarketView('/market-view/usd-krw', AbortSignal.any([signal, AbortSignal.timeout(3500)]))
    if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('text/html')) return null
    return parseMarketFxView(await response.text(), Date.now())
  } catch {
    return null
  }
}

function retryTime(header: string | null, now: number) {
  if (!header) return now
  const at = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header)
  return Number.isFinite(at) ? at : now
}

// Keep the public observation and rate limit in this tab across route changes.
let quote = unavailable
let directQuoteExpiresAt = 0
let marketViewExpiresAt = 0
let nextRequestAt = 0
let request: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const subscribers = new Set<() => void>()

function schedule() {
  clearTimeout(timer)
  if (document.hidden || !subscribers.size) return
  const now = Date.now()
  if (!marketViewExpiresAt && quote !== unavailable && now >= directQuoteExpiresAt) {
    quote = unavailable
    for (const notify of subscribers) notify()
  }
  const directExpiry = marketViewExpiresAt || quote === unavailable ? Infinity : directQuoteExpiresAt
  const wakeAt = Math.min(request ? Infinity : nextRequestAt, directExpiry)
  if (!Number.isFinite(wakeAt)) return
  // A timer also gives a StrictMode unmount the opportunity to cancel the first read.
  timer = setTimeout(() => {
    if (!request && Date.now() >= nextRequestAt) void refresh()
    else schedule()
  }, Math.max(0, Math.min(wakeAt - now, 2147483647)))
}

async function refresh() {
  if (document.hidden || !subscribers.size || request) return
  const controller = new AbortController()
  request = controller
  schedule()
  let refreshAt = 0
  try {
    const view = await readMarketView(controller.signal)
    if (controller.signal.aborted) return
    if (view) {
      quote = {
        value: view.value, observedAt: view.observedAt, weekend: view.weekend,
        change: view.percent ? { percent: view.percent, amount: view.change, baselineDate: view.baselineDate } : null,
      }
      marketViewExpiresAt = view.renderedAt + marketFxViewMaxAgeMs
      const earlyRefreshAt = marketViewExpiresAt - marketViewRefreshLead
      refreshAt = earlyRefreshAt > Date.now() ? earlyRefreshAt : marketViewExpiresAt
      return
    }
    if (marketViewExpiresAt) {
      // Keep the last server price and its comparison together while waiting for a replacement.
      const now = Date.now()
      refreshAt = marketViewExpiresAt > now ? marketViewExpiresAt : now + marketViewRetryInterval
      return
    }
    const response = await fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
    if (controller.signal.aborted) return
    if (response.status === 429) refreshAt = Math.max(Date.now() + interval, retryTime(response.headers.get('Retry-After'), Date.now()))
    const result = response.ok ? readRate(await response.json()) : unavailable
    if (!controller.signal.aborted) {
      quote = result
      directQuoteExpiresAt = Date.now() + interval
    }
  } catch {
    if (!controller.signal.aborted) quote = unavailable
  } finally {
    if (request === controller) {
      request = undefined
      nextRequestAt = refreshAt || Date.now() + interval
      for (const notify of subscribers) notify()
      schedule()
    }
  }
}

function pause() {
  clearTimeout(timer)
  request?.abort()
  request = undefined
}

function syncVisibility() {
  if (document.hidden) pause()
  else schedule()
}

function subscribe(notify: () => void) {
  subscribers.add(notify)
  if (subscribers.size === 1) {
    document.addEventListener('visibilitychange', syncVisibility)
    schedule()
  }
  return () => {
    subscribers.delete(notify)
    if (!subscribers.size) {
      document.removeEventListener('visibilitychange', syncVisibility)
      pause()
    }
  }
}

const readSnapshot = () => marketViewExpiresAt || Date.now() < directQuoteExpiresAt ? quote : unavailable
const emptySnapshot = () => unavailable

export function useHomeFx() {
  return useSyncExternalStore(subscribe, readSnapshot, emptySnapshot)
}
