import { marketBinding } from './api'
import { useEffect, useMemo, useRef, useState } from 'react'
import { aggregateCandles, type Candle, type CandleInterval } from '../candle-data'
import { useMarketCandles } from './candles'
import { useLiveQuote } from './state'

type ObservedCandle = Candle & { firstAt: number; lastAt: number; publishedAt?: number }

/** Live display samples extend stored converted bars, never exchange-trade candles. */
export function useReferenceCandles(id: string, interval: CandleInterval, currency: string, extendLive = true) {
  const quote = useLiveQuote(id)
  const method = !extendLive || quote.pricing === undefined ? undefined : quote.pricing?.method ?? null
  const history = useMarketCandles(id, interval, currency, method)
  const barsMethod = history.data?.pricingMethod ?? null
  // The price moved to another conversion than the stored bars: read the chart again, and join nothing until it matches.
  const mixed = method !== undefined && !!history.data && method !== barsMethod
  const { retry } = history, reread = useRef(retry)
  useEffect(() => { reread.current = retry })
  useEffect(() => { if (mixed) reread.current() }, [mixed])
  const key = `${id}:${interval}:${currency}:${barsMethod ?? ''}`
  const [tail, setTail] = useState<{ key: string; bars: ObservedCandle[] }>({ key: '', bars: [] })
  const blocked = [...quote.reasons, ...(history.data?.reasons ?? [])].some(reason => /POLICY|DISABLED/.test(reason))
  const converted = currency !== marketBinding(id)?.nativeCurrency
  const readable = converted && history.data?.barType === 'sampled_converted_reference'
    && (history.data.status === 'available' || history.data.reasons.every(reason => reason === 'NO_BARS_IN_RANGE'))
  const { value, asOf, delayed, status, streamPublishedAt, currency: quoteCurrency } = quote
  useEffect(() => {
    const at = Date.parse(asOf ?? ''), price = Number(value)
    const publishedAt = streamPublishedAt !== undefined && streamPublishedAt >= at ? streamPublishedAt : undefined
    // oxlint-disable-next-line react/set-state-in-effect -- Accumulate external SSE observations into OHLC, rather than deriving from only the latest quote.
    setTail(previous => {
      if (!extendLive || blocked || !readable) return previous.key === key && !previous.bars.length ? previous : { key, bars: [] }
      if (mixed || value === null || delayed || !['single_market', 'warning'].includes(status) || quoteCurrency !== currency
        || !Number.isFinite(price) || price <= 0 || !Number.isFinite(at) || at > Date.now() || Date.now() - at > 60000) return previous
      const bars = previous.key === key ? previous.bars : []
      const last = bars.at(-1)
      // A price or FX leg can advance while the oldest input timestamp stays the same.
      if (last && (at < last.lastAt || (at === last.lastAt
        && (publishedAt === undefined || publishedAt <= (last.publishedAt ?? last.lastAt))))) return previous
      const point = aggregateCandles([{ time: at / 1000, open: price, high: price, low: price, close: price }], interval)[0]
      if (!point) return previous
      const next = last?.time === point.time
        ? [...bars.slice(0, -1), { ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price, lastAt: at, publishedAt }]
        : [...bars, { ...point, firstAt: at, lastAt: at, publishedAt }]
      return { key, bars: next.slice(-3) }
    })
  }, [key, extendLive, interval, currency, value, asOf, delayed, status, streamPublishedAt, quoteCurrency, readable, blocked, mixed])

  const bars = useMemo(() => {
    if (!readable || blocked) return []
    const merged = new Map(history.bars.map(bar => [bar.time, bar]))
    const evidence = new Map(history.data?.items.map(row => [Date.parse(row.openTime) / 1000, row]))
    for (const observed of extendLive && tail.key === key ? tail.bars : []) {
      const stored = merged.get(observed.time)
      const row = evidence.get(observed.time)
      const firstAt = row?.firstSourceAt ?? row?.firstSampleAt
      const lastAt = Date.parse(row?.lastSourceAt ?? row?.lastSampleAt ?? '')
      const storedAfter = Date.parse(row?.lastObservedAt ?? '')
      // A later stored sample wins over an earlier SSE packet; highs/lows retain both observations.
      const useStoredClose = lastAt > observed.lastAt || (lastAt === observed.lastAt &&
        (observed.publishedAt === undefined || !Number.isFinite(storedAfter) || storedAfter >= observed.publishedAt))
      merged.set(observed.time, stored ? {
        ...stored,
        open: firstAt && Date.parse(firstAt) > observed.firstAt ? observed.open : stored.open,
        high: Math.max(stored.high, observed.high), low: Math.min(stored.low, observed.low),
        close: useStoredClose ? stored.close : observed.close,
      } : { time: observed.time, open: observed.open, high: observed.high, low: observed.low, close: observed.close })
    }
    return [...merged.values()].sort((a, b) => a.time - b.time)
  }, [history.bars, history.data, key, tail, readable, blocked, extendLive])
  return { ...history, bars }
}
