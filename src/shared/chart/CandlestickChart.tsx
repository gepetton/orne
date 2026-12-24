import { ChartSkeleton } from './ChartSkeleton'
import { QuoteSkeleton } from '../ui/QuoteSkeleton'
import { useEffect, useMemo, useRef, useState } from 'react'
import Decimal from 'decimal.js'
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart } from 'lightweight-charts'
import type { AutoscaleInfo, IChartApi, ISeriesApi, UTCTimestamp, Time } from 'lightweight-charts'
import { aggregateCandles, candlePriceLineColor, downColor, movingAverage, upColor } from '../../lib/candle-data'
import { bollingerBands, chartIndicators, exponentialAverage, macdValues, relativeStrength } from '../../lib/chart-indicators'
import { chartSettingsKey, isIndicatorVisible, readChartSettings } from '../../lib/chart-indicator-settings'
import type { IndicatorLine } from '../../lib/chart-indicator-settings'
import ChartIndicatorSettings from './ChartIndicatorSettings'
import type { Candle, CandleInterval } from '../../lib/candle-data'
import type { demoCandles } from '../../lib/demo-candles'
import type { DetailAsset } from '../../lib/detail-assets'
import { assetUnit } from '../../lib/detail-assets'
import { usePreferences } from '../../lib/preferences-context'
import './candlestick-chart.css'

const intervals: [CandleInterval, string][] = [1, 3, 5, 10, 15, 30, 60, 120, 240].map(minutes => [`${minutes}m` as CandleInterval, `${minutes}분`])
const smaLines = ['first', 'second', 'third', 'fourth'] as const
const longIntervals: [CandleInterval, string][] = [['1d', '일'], ['1w', '주'], ['1M', '월'], ['1y', '년']]
const volumeFormat = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 15 })
const compactVolume = new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumSignificantDigits: 4 })
// Volume axis ticks drop the fractions the legend keeps. The chart sizes the price-axis column from
// a long sample value, so 15 significant digits widened a dollar chart's axis to about twice a won chart's.
const volumeAxisWhole = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 })
const volumeAxisSmall = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 2 })
const volumeAxis = (value: number) => (Math.abs(value) >= 1 || value === 0 ? volumeAxisWhole : volumeAxisSmall).format(value)

// The right price scale draws its labels left-aligned. Practice and Arena pad shorter labels with thin
// spaces to the width of a six-digit won price, so a dollar label also ends at the chart edge, under
// the unit label of the indicator line. Labels are measured with the font string the chart builds.
const chartFontSize = 11, chartFontFamily = 'inherit'
const labelMeasure = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
function edgeAligned(format: (value: number) => string) {
  return (value: number) => {
    const text = format(value)
    if (!labelMeasure) return text
    labelMeasure.font = `${chartFontSize}px ${chartFontFamily}`
    const space = labelMeasure.measureText('\u2009').width
    const gap = labelMeasure.measureText('000,000').width - labelMeasure.measureText(text).width
    return space > 0 && gap >= space ? '\u2009'.repeat(Math.floor(gap / space)) + text : text
  }
}
function updatesTail(previous: Candle[], bars: Candle[]) {
  return previous.length > 0 && bars.length >= previous.length && previous.every((bar, i) => {
    const next = bars[i]
    return !!next && bar.time === next.time && (i === previous.length - 1 ||
      (bar.open === next.open && bar.high === next.high && bar.low === next.low && bar.close === next.close && bar.volume === next.volume))
  })
}
export type LiveChartData = { bars: Candle[]; interval: CandleInterval; onInterval: (interval: CandleInterval) => void; loading: boolean; error?: string; retry: () => void; converted: boolean; supportedIntervals?: CandleInterval[]; retentionLimitHint?: string; provisionalTime?: number; history?: { nextBefore: string | null; loading: boolean; error?: string; from?: string; to?: string; manual?: boolean; more: () => void } }
export default function CandlestickChart({ asset, fixture, instrumentDetail = false, volumeUnit = '계약', averageEntryPrice, currentPriceLine, live }: { asset: Pick<DetailAsset, 'id' | 'currency' | 'unit' | 'rate' | 'decimals'>; fixture?: ReturnType<typeof demoCandles>; instrumentDetail?: boolean; volumeUnit?: '주' | '계약' | '단위'; averageEntryPrice?: number; currentPriceLine?: { price: string | null; asOf: string | null }; live?: LiveChartData }) {
  const { theme, timezone } = usePreferences()
  const [narrowViewport, setNarrowViewport] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const sync = () => setNarrowViewport(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const mobileDetail = instrumentDetail && narrowViewport
  const [localInterval, setInterval] = useState<CandleInterval>('1m')
  const interval = live?.interval ?? localInterval
  const [indicatorSettings, setIndicatorSettings] = useState(readChartSettings)
  const enabled = useMemo(() => chartIndicators.filter(({ id }) => isIndicatorVisible(indicatorSettings[id])).map(({ id }) => id), [indicatorSettings])
  const [hover, setHover] = useState<Candle | null>(null)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const candleSeries = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volumeSeries = useRef<ISeriesApi<'Histogram'> | null>(null)
  const drawnBars = useRef<Candle[]>([])
  const indicatorSeries = useRef<{ lines: Map<string, ISeriesApi<'Line'>>; histogram?: ISeriesApi<'Histogram'>; bars: Candle[] }>({
    lines: new Map(), bars: [],
  })
  const settings = useRef<HTMLDetailsElement>(null)
  const cursor = useRef(-1)
  const historyRef = useRef(live?.history)
  const requestedHistory = useRef<string | null>(null)
  const navigatedHistory = useRef<string | null>(null)
  const historyGesture = useRef(false)
  const [visibleHistoryStart, setVisibleHistoryStart] = useState<string | null>(null)
  useEffect(() => { historyRef.current = live?.history }, [live?.history])
  const viewport = useRef<{ key: string; from: number; to: number; anchor: number; index: number; count: number } | null>(null)
  const seriesKey = `${asset.id}:${asset.currency}:${interval}`
  const intraday = interval.endsWith('m')
  const supported = (value: CandleInterval) => (!live?.supportedIntervals || live.supportedIntervals.includes(value)) && !(live?.converted && value === '120m')
  const liveBars = live?.bars
  // Candles are drawn at the quote's displayed decimals, the same rounding as the current-price line, so a
  // converted dollar bar (e.g. 6.6457) no longer sits off a line drawn at 6.65. The fetched bars stay unrounded.
  const bars = useMemo(() => {
    const shown = (value: number) => {
      const scaled = value * Number(asset.rate)
      return Number.isFinite(scaled) ? new Decimal(scaled).toDecimalPlaces(asset.decimals, Decimal.ROUND_HALF_UP).toNumber() : scaled
    }
    return (liveBars ?? (fixture ? aggregateCandles(intraday ? fixture.minute : fixture.daily, interval) : []))
      .map(bar => ({ ...bar, open: shown(bar.open), high: shown(bar.high), low: shown(bar.low), close: shown(bar.close) }))
  }, [fixture, interval, intraday, asset.rate, asset.decimals, liveBars])
  const barsRef = useRef(bars)
  useEffect(() => { barsRef.current = bars }, [bars])
  const lastVolumeBar = bars.findLast(bar => bar.volume !== undefined)
  const hasVolume = lastVolumeBar !== undefined
  const averageEntryColor = theme === 'dark' ? '#a9afb8' : '#727985'
  const usesCurrentPriceLine = currentPriceLine !== undefined
  const rawLivePrice = currentPriceLine?.price ?? null
  const livePrice = rawLivePrice === null ? null : Number(rawLivePrice)
  // Match the quote's decimal display before converting to the chart library's numeric coordinate.
  const roundedLivePrice = rawLivePrice !== null && livePrice !== null && Number.isFinite(livePrice) && livePrice > 0
    ? new Decimal(rawLivePrice).toDecimalPlaces(asset.decimals, Decimal.ROUND_HALF_UP).toNumber() || livePrice
    : null
  // The line's colour compares the unrounded quote with the unrounded open of the running candle.
  const sourceLatest = liveBars?.at(-1)
  const latestOpen = sourceLatest && bars.at(-1)?.time === sourceLatest.time ? { ...sourceLatest, open: sourceLatest.open * Number(asset.rate) } : bars.at(-1)
  const livePriceColor = candlePriceLineColor(livePrice, currentPriceLine?.asOf ?? null, interval, latestOpen, averageEntryColor)
  const selected = (hover && bars.find(bar => bar.time === hover.time)) || bars.at(-1)
  const volumeBar = hover ? selected : lastVolumeBar
  // Practice and Arena charts keep one price-axis width, so a dollar chart (e.g. 20.45) plots as wide
  // as a won chart (e.g. 170,000); longer labels still widen it. Market detail keeps its fitted axis.
  const priceScaleWidth = instrumentDetail ? 0 : 58
  const format = useMemo(() => new Intl.NumberFormat('ko-KR', { minimumFractionDigits: asset.decimals, maximumFractionDigits: asset.decimals }), [asset.decimals])
  const axisLabel = useMemo(() => instrumentDetail ? (label: (value: number) => string) => label : edgeAligned, [instrumentDetail])
  const priceLabel = useMemo(() => axisLabel(format.format), [axisLabel, format])
  const dateFormat = useMemo(() => new Intl.DateTimeFormat('ko-KR', { timeZone: timezone, month: '2-digit', day: '2-digit', ...(intraday ? { hour: '2-digit', minute: '2-digit', hour12: false } : { year: 'numeric' }) }), [timezone, intraday])
  const oscillators = Number(enabled.includes('rsi')) + Number(enabled.includes('macd'))
  useEffect(() => {
    try { localStorage.setItem(chartSettingsKey, JSON.stringify(indicatorSettings)) } catch { /* Session controls still work without storage. */ }
  }, [indicatorSettings])
  useEffect(() => {
    const close = (event: PointerEvent) => { if (settings.current && !settings.current.contains(event.target as Node)) settings.current.open = false }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    const dark = theme === 'dark'
    if (!canvas.current) return
    const instance = createChart(canvas.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: dark ? '#17191d' : '#ffffff' }, textColor: dark ? '#a9afb8' : '#727985', fontFamily: chartFontFamily, fontSize: chartFontSize, attributionLogo: true, panes: { separatorColor: dark ? '#35383f' : '#e6e9ed', enableResize: true } },
      grid: { vertLines: { color: dark ? '#ffffff06' : '#18233605' }, horzLines: { color: dark ? '#ffffff0a' : '#1823360a' } },
      crosshair: { mode: CrosshairMode.Normal },
      // The left-scale renderer right-aligns ticks and price tags. On phones its cell
      // sits on the right; the time series inside the plot still runs left to right.
      leftPriceScale: { visible: mobileDetail, borderVisible: false, minimumWidth: priceScaleWidth, scaleMargins: { top: .08, bottom: .06 } },
      rightPriceScale: { visible: !mobileDetail, borderVisible: false, minimumWidth: priceScaleWidth, scaleMargins: { top: .08, bottom: .06 } },
      timeScale: { borderVisible: false, timeVisible: intraday, secondsVisible: false, rightOffset: 8, barSpacing: 6, minBarSpacing: 2, tickMarkFormatter: (time: Time) => new Intl.DateTimeFormat('ko-KR', { timeZone: timezone, ...(intraday ? { hour: '2-digit', minute: '2-digit', hour12: false } : interval === '1y' ? { year: 'numeric' } : interval === '1M' ? { year: 'numeric', month: 'numeric' } : { month: 'numeric', day: 'numeric' }) }).format(Number(time) * 1000) },
      localization: { locale: 'ko-KR', timeFormatter: (time: Time) => dateFormat.format(Number(time) * 1000) },
    })
    chart.current = instance
    const candle = instance.addSeries(CandlestickSeries, { upColor, downColor, borderVisible: false, wickUpColor: upColor, wickDownColor: downColor, priceFormat: { type: 'custom', formatter: priceLabel, minMove: 10 ** -asset.decimals } })
    candleSeries.current = candle
    drawnBars.current = []
    if (hasVolume) {
      volumeSeries.current = instance.addSeries(HistogramSeries, {
        priceFormat: { type: 'custom', minMove: .01, formatter: axisLabel(mobileDetail ? compactVolume.format : volumeAxis) },
        priceLineVisible: false, lastValueVisible: false,
      }, 1)
      instance.panes()[0]?.setStretchFactor(4)
      instance.panes()[1]?.setStretchFactor(1)
    }
    instance.subscribeCrosshairMove(event => setHover(event.time ? barsRef.current.find(bar => bar.time === Number(event.time)) ?? null : null))
    let previousFrom: number | undefined
    const visible = (range: { from: number; to: number } | null) => {
      if (!root.current || !range) return
      const movedLeft = historyGesture.current && (previousFrom === undefined || range.from < previousFrom)
      historyGesture.current = false
      previousFrom = range.from
      const bars = barsRef.current
      const first = bars[Math.max(0, Math.min(bars.length - 1, Math.ceil(range.from)))]
      const last = bars[Math.max(0, Math.min(bars.length - 1, Math.floor(range.to)))]
      root.current.dataset.visibleFrom = String(first?.time ?? '')
      root.current.dataset.visibleTo = String(last?.time ?? '')
      const history = historyRef.current
      if (!history || history.loading || !bars[0]) return
      if (navigatedHistory.current === seriesKey) {
        setVisibleHistoryStart(range.from <= 0 ? `${seriesKey}:${bars[0].time}` : null)
      }
      if (range.from > 20) {
        requestedHistory.current = null
      } else if (history.nextBefore && (!history.manual || movedLeft)) {
        const request = `${seriesKey}:${history.nextBefore}`
        if (requestedHistory.current !== request || (history.manual && history.error)) {
          requestedHistory.current = request
          history.more()
        }
      }
    }
    instance.timeScale().subscribeVisibleLogicalRangeChange(visible)
    return () => {
      const bars = drawnBars.current
      const range = instance.timeScale().getVisibleLogicalRange()
      const anchorIndex = range ? Math.max(0, Math.min(bars.length - 1, Math.floor(range.from))) : -1
      viewport.current = range && bars[anchorIndex] ? { key: seriesKey, ...range, anchor: bars[anchorIndex].time, index: anchorIndex, count: bars.length } : null
      instance.remove(); chart.current = null; candleSeries.current = null; volumeSeries.current = null; drawnBars.current = []
    }
  }, [hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey, priceScaleWidth, priceLabel, axisLabel])
  useEffect(() => {
    const instance = chart.current, candle = candleSeries.current
    if (!instance || !candle) return
    const old = drawnBars.current
    const range = instance.timeScale().getVisibleLogicalRange()
    const anchorIndex = range ? Math.max(0, Math.min(old.length - 1, Math.floor(range.from))) : -1
    const previous = range && old[anchorIndex] ? { key: seriesKey, ...range, anchor: old[anchorIndex].time, index: anchorIndex, count: old.length } : viewport.current
    const tailOnly = updatesTail(old, bars)
    const volumePoint = (bar: Candle, value: number) => ({ time: bar.time as UTCTimestamp, value, color: `${bar.close >= bar.open ? upColor : downColor}80` })
    if (tailOnly) {
      for (const bar of bars.slice(old.length - 1)) candle.update({ ...bar, time: bar.time as UTCTimestamp })
    } else candle.setData(bars.map(bar => ({ ...bar, time: bar.time as UTCTimestamp })))
    const volume = volumeSeries.current
    if (volume) {
      if (tailOnly && !(old.at(-1)?.volume !== undefined && bars[old.length - 1]?.volume === undefined)) {
        for (const bar of bars.slice(old.length - 1)) if (bar.volume !== undefined) volume.update(volumePoint(bar, bar.volume))
      } else volume.setData(bars.flatMap(bar => bar.volume === undefined ? [] : [volumePoint(bar, bar.volume)]))
    }
    drawnBars.current = bars
    if (tailOnly && old.length === bars.length) return
    const index = previous ? bars.findIndex(bar => bar.time === previous.anchor) : -1
    if (previous?.key === seriesKey && index >= 0) {
      const shift = previous.to >= previous.count - 1 ? bars.length - previous.count : index - previous.index
      instance.timeScale().setVisibleLogicalRange({ from: previous.from + shift, to: previous.to + shift })
    } else if (bars.length) {
      instance.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 180), to: bars.length + 6 })
    }
    cursor.current = bars.length - 1
  }, [bars, hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey])
  useEffect(() => {
    const instance = chart.current, candle = candleSeries.current
    if (!instance || !candle || !usesCurrentPriceLine) return
    const price = roundedLivePrice
    const line = price === null ? null : candle.createPriceLine({
      price, color: livePriceColor, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true,
    })
    candle.applyOptions({
      priceLineVisible: false, lastValueVisible: false,
      autoscaleInfoProvider: price === null ? undefined : (original: () => AutoscaleInfo | null) => {
        const info = original()
        const range = instance.timeScale().getVisibleRange()
        const latest = drawnBars.current.at(-1)
        // Keep the reference price in view at the latest candle without changing the scale of earlier history.
        if (!info?.priceRange || !range || !latest || Number(range.to) < latest.time) return info
        return { ...info, priceRange: {
          minValue: Math.min(info.priceRange.minValue, price), maxValue: Math.max(info.priceRange.maxValue, price),
        } }
      },
    })
    return () => {
      if (candleSeries.current !== candle) return
      if (line) candle.removePriceLine(line)
      candle.applyOptions({ priceLineVisible: true, lastValueVisible: true, autoscaleInfoProvider: undefined })
    }
  }, [usesCurrentPriceLine, roundedLivePrice, livePriceColor, hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey])
  useEffect(() => {
    const candle = candleSeries.current
    if (!candle || averageEntryPrice === undefined) return
    const line = candle.createPriceLine({
      price: averageEntryPrice,
      color: averageEntryColor,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      title: '내 평균',
      axisLabelColor: theme === 'dark' ? '#35383f' : '#edf0f3',
      axisLabelTextColor: theme === 'dark' ? '#d9dde3' : '#505963',
    })
    return () => { if (candleSeries.current === candle) candle.removePriceLine(line) }
  }, [averageEntryPrice, averageEntryColor, hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey])
  useEffect(() => {
    const instance = chart.current
    const cache = indicatorSeries.current
    return () => {
      if (instance && chart.current === instance) {
        for (const series of [...cache.lines.values()].reverse()) instance.removeSeries(series)
        if (cache.histogram) instance.removeSeries(cache.histogram)
      }
      cache.lines.clear()
      cache.histogram = undefined
      cache.bars = []
    }
  }, [indicatorSettings, hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey, priceLabel])
  useEffect(() => {
    const instance = chart.current
    if (!instance) return
    const cache = indicatorSeries.current
    const tailFrom = updatesTail(cache.bars, bars) ? cache.bars.at(-1)?.time : undefined
    const changed = bars.length - cache.bars.length + 1
    const line = (key: string, points: { time: number; value: number }[], style: IndicatorLine, pane = 0, title = '') => {
      const existing = cache.lines.get(key)
      const series = existing ?? instance.addSeries(LineSeries, { color: style.color, lineWidth: style.width, priceLineVisible: false, lastValueVisible: pane > 0 && style.visible, crosshairMarkerVisible: false, title,
        priceFormat: { type: 'custom', formatter: priceLabel, minMove: pane > 0 ? .01 : 10 ** -asset.decimals } }, pane)
      if (!existing) cache.lines.set(key, series)
      if (existing && tailFrom !== undefined) {
        for (const point of points.slice(-changed)) {
          if (point.time >= tailFrom) series.update({ ...point, time: point.time as UTCTimestamp })
        }
      } else series.setData(points.map(point => ({ ...point, time: point.time as UTCTimestamp })))
      return existing ? undefined : series
    }
    const { sma, ema, bollinger, rsi: rsiSettings, macd } = indicatorSettings
    if (enabled.includes('sma')) {
      for (const key of smaLines) {
        const style = sma.lines[key]
        if (style.visible) line('sma-' + key, movingAverage(bars, sma.parameters[key]), style)
      }
    }
    if (enabled.includes('ema') && ema.lines.main.visible) line('ema', exponentialAverage(bars.map(bar => ({ time: bar.time, value: bar.close })), ema.parameters.period), ema.lines.main)
    if (enabled.includes('bollinger')) {
      const bands = bollingerBands(bars, bollinger.parameters.period, bollinger.parameters.deviation)
      if (bollinger.lines.upper.visible) line('bollinger-upper', bands.map(point => ({ time: point.time, value: point.upper })), bollinger.lines.upper)
      if (bollinger.lines.middle.visible) line('bollinger-middle', bands, bollinger.lines.middle)
      if (bollinger.lines.lower.visible) line('bollinger-lower', bands.map(point => ({ time: point.time, value: point.lower })), bollinger.lines.lower)
    }
    let pane = hasVolume ? 2 : 1
    if (enabled.includes('rsi')) {
      const style = rsiSettings.lines.main
      const rsi = line('rsi', relativeStrength(bars, rsiSettings.parameters.period), { ...style, color: style.visible ? style.color : 'transparent' }, pane++, `RSI ${rsiSettings.parameters.period}`)
      if (rsi) {
        rsi.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) })
        for (const [key, price] of [['upper', 70], ['lower', 30]] as const) {
          const level = rsiSettings.lines[key]
          if (level.visible) rsi.createPriceLine({ price, color: level.color, lineWidth: level.width, lineStyle: 2, axisLabelVisible: false })
        }
      }
    }
    if (enabled.includes('macd')) {
      const values = macdValues(bars, macd.parameters.fast, macd.parameters.slow, macd.parameters.signal)
      const style = macd.lines.histogram
      if (style.visible) {
        const existing = cache.histogram
        const histogram = existing ?? instance.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: priceLabel, minMove: .01 } }, pane)
        const histogramPoint = (point: { time: number; value: number }) => ({ ...point, time: point.time as UTCTimestamp, color: `${point.value >= 0 ? style.color : style.downColor}80` })
        if (existing && tailFrom !== undefined) {
          for (const point of values.histogram.slice(-changed)) {
            if (point.time >= tailFrom) histogram.update(histogramPoint(point))
          }
        } else histogram.setData(values.histogram.map(histogramPoint))
        cache.histogram = histogram
      }
      if (macd.lines.main.visible) line('macd', values.line, macd.lines.main, pane, 'MACD')
      if (macd.lines.signal.visible) line('macd-signal', values.signal, macd.lines.signal, pane, 'Signal')
    }
    if (!cache.bars.length) instance.panes().forEach((item, index) => item.setStretchFactor(index === 0 ? 4 : 1.25))
    cache.bars = bars
  }, [indicatorSettings, enabled, bars, hasVolume, mobileDetail, theme, intraday, format, dateFormat, asset.decimals, timezone, interval, seriesKey, priceLabel])
  function changeInterval(value: CandleInterval) {
    navigatedHistory.current = null
    historyGesture.current = false
    setVisibleHistoryStart(null)
    setHover(null); if (live) live.onInterval(value); else setInterval(value)

  }
  const retentionLimitHint = bars[0] && visibleHistoryStart === `${seriesKey}:${bars[0].time}`
    ? live?.retentionLimitHint : undefined
  function markHistoryGesture() {
    navigatedHistory.current = seriesKey
    historyGesture.current = true
  }
  const indicatorMenu = (
    <details className="candle-indicator-settings" ref={settings} onKeyDown={event => { if (event.key === 'Escape' && settings.current?.open) { event.stopPropagation(); settings.current.open = false; settings.current.querySelector('summary')?.focus() } }}>
      <summary>지표 <span aria-hidden="true">⌄</span></summary>
      <ChartIndicatorSettings value={indicatorSettings} onChange={setIndicatorSettings} />
    </details>
  )
  return <section ref={root} className={`candle-chart ${expanded ? 'is-expanded' : ''}`} aria-label="캔들 차트" data-interval={interval} data-bars={bars.length} data-volume={bars.some(bar => bar.volume !== undefined)} data-indicators={enabled.join(',')} style={{ '--candle-extra-height': `${oscillators * 110}px` } as React.CSSProperties}>
    <div className="candle-heading">
    <div className="candle-legend" aria-live="off">{selected ? <>
      <time>{dateFormat.format(selected.time * 1000)}</time>
      {selected.time === live?.provisionalTime && <span className="text-muted">진행 중</span>}
      <span className={selected.close >= selected.open ? 'market-up' : 'market-down'}>{(['open', 'high', 'low', 'close'] as const).map((key, index) => <span key={key}>{['시', '고', '저', '종'][index]} <b>{format.format(selected[key])}</b></span>)}</span>
    </> : <QuoteSkeleton status={live?.loading ? 'loading' : 'unavailable'} />}</div>
    {narrowViewport && indicatorMenu}
    <div className="candle-toolbar"><select className="candle-interval" aria-label="봉 주기" value={intraday ? interval : ''} onChange={event => changeInterval(event.target.value as CandleInterval)}><option value="" disabled hidden>분</option>{intervals.map(([value, label]) => <option key={value} value={value} disabled={!supported(value)}>{label}</option>)}</select>
      <div className="candle-ranges" role="group" aria-label="봉 주기 선택">{longIntervals.map(([value, label]) => <button key={value} disabled={!supported(value)} title={!supported(value) ? '이 주기는 현재 제공하지 않습니다' : undefined} aria-pressed={interval === value} onClick={() => changeInterval(value)}>{label}</button>)}</div>
      <button className="candle-expand" aria-label={expanded ? '차트 축소' : '차트 확대'} onClick={async () => { if (document.fullscreenElement) await document.exitFullscreen(); else await root.current?.requestFullscreen() }}>⛶</button>
    </div>
    </div>
    <div className="candle-indicator-bar">
      {!narrowViewport && indicatorMenu}
      <span className="candle-active-indicators">
        {enabled.length === 0 ? '지표 없음' : chartIndicators.filter(item => enabled.includes(item.id)).map(item => (
          <span key={item.id} className="candle-active-indicator">
            {item.label}
            {item.id === 'sma' && smaLines.filter(key => indicatorSettings.sma.lines[key].visible).map(key => (
              <span key={key}>
                <span className="candle-indicator-swatch" aria-hidden="true" style={{ backgroundColor: indicatorSettings.sma.lines[key].color }} />
                {indicatorSettings.sma.parameters[key]}
              </span>
            ))}
          </span>
        ))}
      </span>
      <small>{asset.currency === 'KRW' ? '원화' : assetUnit(asset, 'ko')}</small>
    </div>
    {bars.length > 0 && averageEntryPrice !== undefined && <span className="sr-only">
      내 평균 {asset.currency === 'USD' ? `$${format.format(averageEntryPrice)}` : `${format.format(averageEntryPrice)}원`}
    </span>}
    {live?.error && <p className="candle-indicator-empty" role="alert">{live.error} <button onClick={live.retry}>다시 불러오기</button></p>}
    <div className="relative">
    {!bars.length && <ChartSkeleton loading={Boolean(live?.loading)} className="absolute inset-0" />}
    <div ref={canvas} className={`candle-canvas ${mobileDetail ? 'candle-axis-at-edge' : ''} ${!bars.length ? 'invisible' : ''}`} aria-hidden={!bars.length} tabIndex={bars.length ? 0 : -1} role="group" aria-label="가격과 거래량 차트. 좌우 방향키로 봉 조회, 마우스 드래그로 이동, 휠로 확대" onPointerMoveCapture={event => {
      if (event.buttons === 1) markHistoryGesture()
    }} onTouchMoveCapture={markHistoryGesture} onWheelCapture={markHistoryGesture} onKeyDown={event => {
      if (!bars.length) return
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'ArrowLeft' || event.key === 'Home') markHistoryGesture()
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? bars.length - 1 : Math.max(0, Math.min(bars.length - 1, cursor.current + (event.key === 'ArrowLeft' ? -1 : 1)))
      cursor.current = index; setHover(bars[index] ?? null)
      chart.current?.timeScale().scrollToPosition(index - bars.length + 8, false)
    }} />
    </div>
    {live?.history?.error && <p className="candle-indicator-empty" role="alert">이전 차트를 불러오지 못했습니다. 차트를 이동하면 다시 시도합니다.</p>}
    {retentionLimitHint && <p className="mt-2 text-xs text-muted" data-testid="chart-retention" role="status">{retentionLimitHint}</p>}
    {(live ? hasVolume : bars.length > 0) && <div className="candle-volume-note">
      {live ? <>
        {!hover && volumeBar && volumeBar.time !== selected?.time && <time>{dateFormat.format(volumeBar.time * 1000)} </time>}
        거래량 <strong>{volumeBar?.volume === undefined ? '—' : volumeFormat.format(volumeBar.volume)}</strong>
      </> : bars[0]?.volume !== undefined ? `거래량 · ${volumeUnit === '단위' ? '수량' : `${volumeUnit} 단위`}` : '거래량 미제공'}
    </div>}
  </section>
}
