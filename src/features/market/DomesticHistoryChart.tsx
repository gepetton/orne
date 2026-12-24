import { useEffect, useImperativeHandle, useMemo, useState, type ComponentProps, type Ref } from 'react'
import { aggregateCandles, type Candle, type CandleInterval } from '../../lib/candle-data'
import { domesticDailySeconds, domesticStockHistoryOhlcPath, parseDomesticStockHistoryOhlc } from '../../lib/market/domestic-stock-history-format'
import { fetchMarketView } from '../../lib/market/fetch-market-view'
import CandlestickChart from '../../shared/chart/CandlestickChart'

type History = NonNullable<ReturnType<typeof parseDomesticStockHistoryOhlc>>
type ChartProps = Pick<ComponentProps<typeof CandlestickChart>, 'asset' | 'currentPriceLine' | 'averageEntryPrice' | 'instrumentDetail'>
const refreshMs = 15 * 60_000
const dayMs = domesticDailySeconds * 1000
const utcDayStart = (now: number) => Math.floor(now / dayMs) * dayMs
const nextRefreshAt = (now: number) => Math.min(now + refreshMs, utcDayStart(now) + dayMs)
let retained: { data: History; until: number } | undefined
// Right after the source moves the document may still hold the earlier one; it is read again sooner.
const waitingRefreshMs = 60_000
const seriesOf = (data: History | null, sources: string[]) => sources.map(source => data?.series[source]).find(Boolean)

export default function DomesticHistoryChart({ ref, sources, interval, onInterval, liveDays, ...chartProps }: ChartProps & {
  /** The contract the price comes from, or every possible one while no price has come. */
  sources: string[]; ref: Ref<Candle[]>; interval: CandleInterval; onInterval: (value: CandleInterval) => void; liveDays?: Candle[]
}) {
  const [data, setData] = useState(() => retained && retained.until > Date.now() ? retained.data : null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [today, setToday] = useState(() => utcDayStart(Date.now()) / 1000)
  const sourceKey = sources.join(' ')
  const series = useMemo(() => seriesOf(data, sourceKey.split(' ')), [data, sourceKey])
  const bars = useMemo(() => {
    if (!data || !series) return []
    const days = new Map(series.map(bar => [bar.time, bar]))
    for (const bar of liveDays ?? []) if (bar.time >= data.liveFrom) days.set(bar.time, bar)
    return aggregateCandles([...days.values()].sort((a, b) => a.time - b.time), interval)
  }, [data, series, interval, liveDays])
  useImperativeHandle(ref, () => bars, [bars])
  const latest = bars.at(-1)?.time

  useEffect(() => {
    const holds = (history: History | null) => Boolean(seriesOf(history, sourceKey.split(' ')))
    let waiting = false
    let request: AbortController | undefined
    let poll: ReturnType<typeof setTimeout> | undefined
    function schedule(at: number) {
      clearTimeout(poll)
      if (!document.hidden) poll = setTimeout(refresh, Math.max(0, at - Date.now()))
    }
    async function refresh() {
      if (document.hidden || request) return
      const controller = new AbortController()
      request = controller
      setToday(utcDayStart(Date.now()) / 1000)
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
        const response = await fetchMarketView(domesticStockHistoryOhlcPath, signal)
        if (!response.ok) throw new Error('history not available')
        const html = response.status === 200 && response.headers.get('content-type')?.startsWith('text/html') ? await response.text() : ''
        if (controller.signal.aborted) return
        const now = Date.now()
        const history = parseDomesticStockHistoryOhlc(html, now)
        retained = history ? { data: history, until: nextRefreshAt(now) } : undefined
        setData(history)
        setToday(utcDayStart(now) / 1000)
        waiting = Boolean(history) && !holds(history)
        setFailed(!holds(history))
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (request === controller) {
          request = undefined
          schedule(waiting ? Date.now() + waitingRefreshMs : nextRefreshAt(Date.now()))
        }
      }
    }
    function pause() {
      clearTimeout(poll)
      const pending = request
      request = undefined
      pending?.abort()
    }
    function resume() {
      if (retained && retained.until > Date.now() && holds(retained.data)) {
        setData(retained.data)
        schedule(retained.until)
      }
      else void refresh()
    }
    function visibility() {
      if (document.hidden) pause()
      else resume()
    }
    document.addEventListener('visibilitychange', visibility)
    resume()
    return () => { document.removeEventListener('visibilitychange', visibility); pause() }
  }, [retry, sourceKey])

  return <CandlestickChart {...chartProps} live={{
    bars, interval, onInterval, loading: !series && !failed, converted: true,
    provisionalTime: interval === '1d' && latest === today ? today : undefined,
    error: failed && !series ? '과거 원화 캔들을 불러오지 못했습니다.' : undefined,
    retry: () => { setFailed(false); setRetry(value => value + 1) },
  }} />
}
