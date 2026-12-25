import { useEffect, useState } from 'react'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { HomeUsdKrw } from './HomeUsdKrw'
import { LiveMarketQuote } from './LiveMarketQuote'
import { marketHours, marketState } from './market-hours'

const stateNames = { open: '정규장', closed: '마감', holiday: '휴장' }
const card = 'grid min-h-16 min-w-0 content-center overflow-hidden rounded-[14px] bg-(--card-top) px-3.5 py-[7px] whitespace-nowrap'
const label = 'text-[13px]/[18px] font-medium text-muted'
/** Whole minutes; the time that is left is rounded up, so it ends at the bell. */
function length(ms: number, left: boolean) {
  const minutes = Math.max(0, left ? Math.ceil(ms / 60_000) : Math.floor(ms / 60_000))
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60)
  if (days) return `${days}일${hours ? ` ${hours}시간` : ''}`
  return hours ? `${hours}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}` : `${minutes}분`
}

/** Every clock on the page changes at the same moment, when the second does. */
function useSecond() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => { setNow(Date.now()); timer = setTimeout(tick, 1000 - Date.now() % 1000) }
    timer = setTimeout(tick, 1000 - Date.now() % 1000)
    return () => clearTimeout(timer)
  }, [])
  return now
}
const left = 'justify-self-end text-[13px]/[18px] font-normal text-muted'
function MarketClock({ name, hours, now }: { name: string; hours: typeof marketHours.korea | typeof marketHours.us; now: number }) {
  const market = marketState(hours, now)
  const day = new Intl.DateTimeFormat('ko-KR', { timeZone: hours.zone, day: 'numeric', weekday: 'short' }).format(now)
  const time = new Intl.DateTimeFormat('ko-KR', { timeZone: hours.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)
  return <div className="col-span-full grid grid-cols-subgrid items-center whitespace-nowrap">
    <span className={label}>{name}</span>
    {market ? <strong data-state={market.state} className="rounded-[4px] bg-(--board-hover) px-1.5 text-center text-[13px]/[18px] font-semibold text-muted data-[state=open]:bg-(--orne-accent-64) data-[state=open]:text-(color:--orne-paper)">{stateNames[market.state]}</strong> : <span />}
    <time className="numerals text-[14px]/5 font-semibold"><span className="text-[13px]/[18px] font-normal text-muted">{day}</span> {time}</time>
    {market?.since !== undefined ? <small className={left}>마감 {length(now - market.since, false)} 지남</small>
      : market?.until !== undefined && <small className={left}>{market.state === 'open' ? '마감' : '개장'}까지 {length(market.until - now, true)}</small>}
  </div>
}
function MarketClocks({ wide }: { wide: boolean }) {
  const now = useSecond()
  return <li className={`${card} grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2.5 gap-y-1 ${wide ? '' : 'col-span-2'}`}><MarketClock name="한국" hours={marketHours.korea} now={now} /><MarketClock name="뉴욕" hours={marketHours.us} now={now} /></li>
}

/** Above the board: the index, the exchange rate, and whether each stock market is trading. */
export function MarketSummary({ columns }: { columns: 2 | 3 }) {
  const { locale } = usePreferences()
  return <ul className={`market-summary grid gap-3 text-foreground ${columns === 3 ? 'grid-cols-3' : 'grid-cols-4'}`} aria-label="주요 시세">
    <li className={card}><span className={label}>{locale === 'ko' ? '코스피' : 'KOSPI'}</span><ErrorBoundary message="코스피 정보를 표시할 수 없습니다."><LiveMarketQuote id={kospiEstimateId} summary /></ErrorBoundary></li>
    <li className={card}><span className={label}>USD/KRW</span><ErrorBoundary message="USD/KRW 정보를 표시할 수 없습니다."><HomeUsdKrw /></ErrorBoundary></li>
    <MarketClocks wide={columns === 3} />
  </ul>
}
