import { useEffect, useRef, useState } from 'react'
import type { Candle, CandleInterval } from '../candle-data'
import { marketBinding, marketGet } from './api'
import { readHistoryPage } from './history-read'
import { readCandleReply, type CandleReply } from './candle-reply'
const noBars: Candle[] = []
export const apiInterval = (interval: CandleInterval) => ({ '60m': '1h', '120m': '2h', '240m': '4h' }[interval as '60m'] ?? interval)
type CandleState = { key: string; data?: CandleReply; error?: string; historyError?: string; loadingMore: boolean; from?: string; to?: string }
const mergeItems = (older: CandleReply['items'], newer: CandleReply['items']) =>
  [...new Map([...older, ...newer].map(row => [Date.parse(row.openTime), row])).values()].sort((a, b) => Date.parse(a.openTime) - Date.parse(b.openTime))
const retentionGuidance: Record<number, { period: string; nextInterval: string }> = {
  90: { period: '90일', nextInterval: '5분봉' },
  365: { period: '1년', nextInterval: '1시간봉' },
  730: { period: '2년', nextInterval: '일봉' },
}

export async function readFiveMinuteBars(id: string, currency: string, to: string, signal: AbortSignal) {
  const binding = marketBinding(id)
  if (!binding || binding.currency !== currency) return []
  const from = new Date(Date.parse(to) - 31 * 86400000).toISOString()
  const query = new URLSearchParams({ interval: '5m', currency, limit: '30', from, to })
  const raw = await marketGet<unknown>(`/instruments/${encodeURIComponent(binding.instrumentId)}/reference-bars?${query}`, signal)
  const reply = readCandleReply(raw)
  if (reply.status !== 'available' || reply.barType !== 'sampled_converted_reference') return []
  return reply.items.filter(bar => bar.time % 300 === 0 && bar.time <= Date.parse(to) / 1000)
    .sort((a, b) => a.time - b.time)
}

/** `method`: how the live price is converted. Bars converted another way are read again in full, never merged. */
export function useMarketCandles(id: string, interval: CandleInterval, currency: string, method?: string | null) {
  const wantedMethod = useRef(method)
  useEffect(() => { wantedMethod.current = method }, [method])
  const key = `${id}:${interval}:${currency}`
  const calendarPeriod = interval === '1w' || interval === '1M' || interval === '1y'
  const [state, setState] = useState<CandleState>({ key: '', loadingMore: false })
  const actions = useRef<{ key: string; more: () => void; retry: () => void } | null>(null)
  useEffect(() => {
    const binding = marketBinding(id)
    const controller = new AbortController()
    if (!binding) return
    const { nativeCurrency, instrumentId } = binding
    // Explicit bounded windows: the API defaults may contain fewer than one full page.
    const minutes = interval.endsWith('m') ? Number.parseInt(interval) : null
    // First request remains compatible with the deployed API; expand only after capability acknowledgement.
    let retentionSupported = false
    let reloadExpanded = false
    const converted = currency !== nativeCurrency
    const windowAt = (now: number) => {
      // Converted bars end the window on the next minute: viewers in one minute send one URL and share
      // the data CDN and the API read cache. A bound after now still includes the open bucket.
      const to = converted ? Math.ceil(now / 60_000) * 60_000 : now
      const days = calendarPeriod ? 3650 : minutes === null ? 3650 : retentionSupported
        ? (minutes < 5 ? 90 : minutes < 60 ? 365 : 730) : (minutes < 60 ? 31 : 366)
      return { from: new Date(to - days * 86400000).toISOString(), to: new Date(to).toISOString() }
    }
    const historyWindow = windowAt(Date.now())
    let snapshot: CandleState = { key, loadingMore: false, ...historyWindow }
    let paged = false
    let lastFull = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    const publish = (patch: Partial<CandleState>) => {
      snapshot = { ...snapshot, ...patch }
      if (!controller.signal.aborted) setState(snapshot)
    }
    async function load(older = false) {
      if (running || controller.signal.aborted || document.hidden) return
      const before = older ? snapshot.data?.nextBefore : null
      if (older && !before) return
      clearTimeout(timer)
      running = true
      if (older) publish({ loadingMore: true, historyError: undefined })
      try {
        const { response, after, window } = await readHistoryPage(async () => {
          const fullWindow = windowAt(Date.now())
          const existing = snapshot.data?.items ?? []
          const converts = wantedMethod.current === undefined || !snapshot.data || snapshot.data.pricingMethod === wantedMethod.current
          const delta = !older && converts && existing.length > 0 && Date.now() - lastFull < 300000
          const latest = existing.slice(-2)[0]?.openTime
          const after = delta && latest && Date.parse(latest) >= Date.parse(fullWindow.from) ? latest : undefined
          const window = older ? historyWindow : fullWindow
          const query = new URLSearchParams({ interval: apiInterval(interval), limit: '500', ...(converted ? { currency } : {}), ...window, ...(before ? { before } : {}), ...(after ? { after } : {}) })
          const response = await marketGet<unknown>(`/instruments/${encodeURIComponent(instrumentId)}/${converted ? 'reference-bars' : 'candles'}?${query}`, controller.signal)
          return { response, after, window }
        }, controller.signal)
        if (controller.signal.aborted) return
        const data = readCandleReply(response)
        const upgraded = !retentionSupported && data.retention?.policy === 'market-history-v1'
        if (upgraded) retentionSupported = true
        const blocked = data.reasons.some(reason => /POLICY|DISABLED/.test(reason))
        if (after && data.nextBefore && !blocked) {
          lastFull = 0; paged = false;
          return
        }
        const replaced = !blocked && !!snapshot.data && snapshot.data.pricingMethod !== data.pricingMethod
        if (replaced && (older || after)) {
          lastFull = 0; paged = false; reloadExpanded = true
          return
        }
        if (replaced) paged = false
        if (blocked) {
          paged = false
          publish({ data: { ...data, items: [], nextBefore: null }, error: '현재 이 차트 데이터를 제공할 수 없습니다.', historyError: undefined })
        } else if (older && snapshot.data) {
          // Historical responses cannot overwrite the more recently observed current page.
          const nextBefore = data.nextBefore && before && Date.parse(data.nextBefore) < Date.parse(before) ? data.nextBefore : null
          paged = true
          publish({ data: { ...snapshot.data, items: mergeItems(data.items, snapshot.data.items), nextBefore }, historyError: undefined })
        } else {
          const previous = snapshot.data
          if (!after) lastFull = Date.now()
          const replacementFrom = after ?? (data.nextBefore && data.items[0] ? data.items.reduce((first, row) => Date.parse(row.openTime) < Date.parse(first) ? row.openTime : first, data.items[0].openTime) : window.from)
          const retained = previous?.items.filter(row => Date.parse(row.openTime) >= Date.parse(window.from) && Date.parse(row.openTime) < Date.parse(replacementFrom)) ?? []
          publish({ data: (paged || after) && previous ? { ...data, items: mergeItems(retained, data.items), nextBefore: retained.length ? previous.nextBefore : data.nextBefore } : { ...data, items: mergeItems([], data.items) }, error: undefined })
          if (!paged) Object.assign(historyWindow, window)
          publish({ ...historyWindow })
        }
        if (upgraded && !calendarPeriod && minutes !== null && !blocked) { lastFull = 0; paged = false; reloadExpanded = true }
      } catch (error) {
        if (!controller.signal.aborted && error instanceof Error && error.message === 'API_404') {
          paged = false; publish({ data: undefined, error: '현재 이 차트 데이터를 제공할 수 없습니다.', historyError: undefined })
          return
        }
        if (controller.signal.aborted) return
        if (older) publish({ historyError: '이전 봉을 불러오지 못했습니다.' })
        else if (!snapshot.data?.items.length) publish({ error: '차트 데이터를 불러오지 못했습니다.' })
      } finally {
        running = false
        if (!controller.signal.aborted) {
          if (older) publish({ loadingMore: false })
          const refreshMs = calendarPeriod ? 60000 : converted ? 5000 : 15000
          timer = setTimeout(() => { void load() }, reloadExpanded ? 0 : refreshMs)
          reloadExpanded = false
        }
      }
    }
    actions.current = { key, more: () => { void load(true) }, retry: () => { void load() } }
    const visibility = () => { if (document.hidden) clearTimeout(timer); else void load() }
    document.addEventListener('visibilitychange', visibility)
    void load()
    return () => { controller.abort(); clearTimeout(timer); actions.current = null; document.removeEventListener('visibilitychange', visibility) }
  }, [id, interval, currency, key, calendarPeriod])
  const current = state.key === key ? state : undefined
  const data = current?.data
  const bars = data?.items ?? noBars
  const retention = data?.retention?.policy === 'market-history-v1' ? data.retention : undefined
  const guidance = retention?.days ? retentionGuidance[retention.days] : undefined
  const retentionNotice = !retention ? undefined
    : guidance && `현재 주기는 최근 ${guidance.period}까지 조회할 수 있습니다. 이전 구간은 ${guidance.nextInterval} 이상을 선택하세요.`
  const cutoff = Date.parse(retention?.retainedFrom ?? '')
  const oldest = Date.parse(data?.items[0]?.openTime ?? '')
  // The server cutoff is midnight UTC and the rolling query can start later on that day.
  const retentionLimitHint = guidance && data?.nextBefore === null
    && oldest >= cutoff && oldest < cutoff + 86_400_000
    ? `${guidance.period} 이전을 보려면 ${guidance.nextInterval} 이상을 선택하세요.` : undefined
  return { bars, retentionNotice, retentionLimitHint, loading: !current, error: current?.error, data, retry: () => { if (actions.current?.key === key) actions.current.retry() },
    history: { nextBefore: data?.nextBefore ?? null, loading: current?.loadingMore ?? false, error: current?.historyError,
      from: current?.from, to: current?.to, more: () => { if (actions.current?.key === key) actions.current.more() } } }
}
