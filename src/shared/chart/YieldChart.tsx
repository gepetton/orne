import { use, useEffect, useMemo, useRef, useState } from 'react'
import { ColorType, CrosshairMode, LineSeries, createChart } from 'lightweight-charts'
import type { IChartApi, ISeriesApi, Time, UTCTimestamp } from 'lightweight-charts'
import type { Observation } from '../../lib/market/observations'
import type { DetailAsset } from '../../lib/detail-assets'
import { usePreferences } from '../../lib/preferences-context'
import './candlestick-chart.css'

const ranges = [['1M', '1개월'], ['3M', '3개월'], ['6M', '6개월'], ['1Y', '1년'], ['ALL', '전체']] as const
type Range = typeof ranges[number][0]

let demoSeries: Promise<typeof import('../../lib/demo-series')> | undefined

export type LiveObservations = { items: Pick<Observation, 'periodStart' | 'value'>[]; unit: string; loading: boolean; error?: string; nextBefore: string | null; retry: () => void; more: () => void }
export default function YieldChart({ asset, live }: { asset: DetailAsset; live?: LiveObservations }) {
  const { theme, locale, timezone } = usePreferences()
  const unit = live?.unit ?? '%'
  const decimals = live ? 2 : asset.decimals
  const sampleSeries = live ? undefined : use(demoSeries ??= import('../../lib/demo-series')).assetSeries
  const liveItems = live?.items
  const [range, setRange] = useState<Range>('1Y')
  const [hover, setHover] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const series = useRef<ISeriesApi<'Line'> | null>(null)
  const cursor = useRef(-1)
  const keyboardInspection = useRef(false)
  // Live dates are observation dates, never invented release timestamps.
  const points = useMemo(() => {
    if (!liveItems) return (sampleSeries?.(asset, range) ?? []).flatMap(point => {
      const time = point.time ? Date.parse(point.time) : NaN
      const value = Number(point.value) * Number(asset.rate)
      return Number.isFinite(time) && Number.isFinite(value) ? [{ time: Math.floor(time / 1000) as UTCTimestamp, value }] : []
    })
    const latest = liveItems.at(-1)?.periodStart
    const cutoff = latest ? Date.parse(latest) - ({ '1M': 31, '3M': 93, '6M': 186, '1Y': 366, 'ALL': Infinity }[range] * 86400000) : -Infinity
    return liveItems.filter(point => point.value !== null && Date.parse(point.periodStart) >= cutoff).map(point => ({ time: Math.floor(Date.parse(point.periodStart) / 1000) as UTCTimestamp, value: Number(point.value) }))
  }, [asset, range, liveItems, sampleSeries])
  const selected = points[hover ?? points.length - 1]
  const format = useMemo(() => new Intl.NumberFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }), [locale, decimals])
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }), [locale, timezone])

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
      layout: { background: { type: ColorType.Solid, color: dark ? '#17191d' : '#ffffff' },
        textColor: dark ? '#a9afb8' : '#727985', fontFamily: 'inherit', fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: dark ? '#ffffff06' : '#18233605' }, horzLines: { color: dark ? '#ffffff0a' : '#1823360a' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false, minimumWidth: 72, scaleMargins: { top: .08, bottom: .08 } },
      timeScale: { borderVisible: false, timeVisible: false, secondsVisible: false, rightOffset: 1,
        tickMarkFormatter: (time: Time) => new Intl.DateTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
          timeZone: timezone, month: 'numeric', day: 'numeric',
        }).format(Number(time) * 1000) },
      localization: { locale: locale === 'ko' ? 'ko-KR' : 'en-US',
        priceFormatter: (value: number) => `${format.format(value)} ${unit}`,
        timeFormatter: (time: Time) => dateFormat.format(Number(time) * 1000) },
    })
    const line = instance.addSeries(LineSeries, {
      color: dark ? '#8eafc6' : '#527d97', lineWidth: 2,
      priceFormat: { type: 'custom', formatter: (value: number) => `${format.format(value)} ${unit}`, minMove: 10 ** -decimals },
    })
    line.setData(points)
    instance.timeScale().fitContent()
    const byTime = new Map(points.map((point, index) => [Number(point.time), index]))
    instance.subscribeCrosshairMove(event => {
      if (keyboardInspection.current) return
      const index = event.time === undefined ? null : byTime.get(Number(event.time)) ?? null
      if (index !== null) cursor.current = index
      setHover(index)
    })
    chart.current = instance
    series.current = line
    cursor.current = points.length - 1
    return () => { instance.remove(); chart.current = null; series.current = null }
  }, [points, theme, locale, timezone, format, dateFormat, decimals, unit])

  return <section ref={root} className={`candle-chart yield-chart ${expanded ? 'is-expanded' : ''}`}
    aria-label={live ? '관측값 차트' : '국채 금리 차트'} data-asset={asset.id} data-range={range} data-points={points.length}>
    <div className="candle-heading">
      <div className="candle-legend" aria-live="off">
        {selected ? <><time>{dateFormat.format(selected.time * 1000)}</time><span>{live ? '관측값' : '금리'} <b data-testid="yield-chart-value">{format.format(selected.value)} {unit}</b></span></> : <span role="status">{live?.loading ? null : live?.error ? '이력 수신 오류' : '제공되는 관측 이력이 없습니다.'}</span>}
      </div>
      <div className="candle-toolbar">
        <div className="candle-ranges" role="group" aria-label={live ? '관측값 조회 기간' : '금리 조회 기간'}>
          {ranges.map(([value, label]) => <button key={value} aria-pressed={range === value}
            onClick={() => { keyboardInspection.current = false; setHover(null); setRange(value) }}>{live && value === 'ALL' ? '불러온 전체' : label}</button>)}
        </div>
        <button className="candle-expand" aria-label={expanded ? '차트 축소' : '차트 확대'} onClick={async () => {
          if (document.fullscreenElement) await document.exitFullscreen()
          else await root.current?.requestFullscreen()
        }}>⛶</button>
      </div>
    </div>
    <div ref={canvas} className="candle-canvas" tabIndex={0} role="group"
      aria-label="관측값 추이. 좌우 방향키로 값 조회, 마우스 드래그로 이동, 휠로 확대"
      onPointerMove={() => { keyboardInspection.current = false }}
      onPointerDown={() => { keyboardInspection.current = false }}
      onKeyDown={event => {
        if (!points.length) return
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1
          : Math.max(0, Math.min(points.length - 1, cursor.current + (event.key === 'ArrowLeft' ? -1 : 1)))
        cursor.current = index
        keyboardInspection.current = true
        const point = points[index]
        if (!point) return
        const visible = chart.current?.timeScale().getVisibleLogicalRange()
        if (visible && (index < visible.from || index > visible.to)) {
          const half = (visible.to - visible.from) / 2
          chart.current?.timeScale().setVisibleLogicalRange({ from: index - half, to: index + half })
        }
        if (series.current) chart.current?.setCrosshairPosition(point.value, point.time, series.current)
        setHover(index)
      }} />
    {live && <div className="feature-footnote">기간은 마지막 관측일 기준입니다. 선은 제공된 관측값을 연결하며 실시간 체결 흐름이 아닙니다.
      {live.error ? <><p role="alert">{live.error}</p><button className="ob-button" disabled={live.loading} onClick={live.retry}>이력 다시 불러오기</button></> : live.nextBefore && <button className="ob-button ml-2" disabled={live.loading} onClick={live.more}>이전 관측값 더 보기</button>}
    </div>}
  </section>
}
