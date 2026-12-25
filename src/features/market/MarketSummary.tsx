import { useEffect, useState } from 'react'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { HomeUsdKrw } from './HomeUsdKrw'
import { LiveMarketQuote } from './LiveMarketQuote'
import { marketHours, marketState } from './market-hours'

const stateNames = { open: '정규장', closed: '마감', holiday: '휴장' }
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
function MarketClock({ name, hours, now }: { name: string; hours: typeof marketHours.korea | typeof marketHours.us; now: number }) {
  const market = marketState(hours, now)
  const day = new Intl.DateTimeFormat('ko-KR', { timeZone: hours.zone, day: 'numeric', weekday: 'short' }).format(now)
  const time = new Intl.DateTimeFormat('ko-KR', { timeZone: hours.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)
  return <div className="market-clock">
    <span className="market-headline-label">{name}</span>
    {market ? <strong data-state={market.state}>{stateNames[market.state]}</strong> : <span />}
    <time className="numerals"><span>{day}</span> {time}</time>
    {market?.since !== undefined ? <small>마감 {length(now - market.since, false)} 지남</small>
      : market?.until !== undefined && <small>{market.state === 'open' ? '마감' : '개장'}까지 {length(market.until - now, true)}</small>}
  </div>
}
function MarketClocks() {
  const now = useSecond()
  return <li className="market-clocks"><MarketClock name="한국" hours={marketHours.korea} now={now} /><MarketClock name="뉴욕" hours={marketHours.us} now={now} /></li>
}

/** Above the board: the index, the exchange rate, and whether each stock market is trading. */
export function MarketSummary() {
  const { locale } = usePreferences()
  return <ul className="market-summary" aria-label="주요 시세">
    <li className="market-headline-estimate"><span className="market-headline-label">{locale === 'ko' ? '코스피' : 'KOSPI'}</span><ErrorBoundary message="코스피 정보를 표시할 수 없습니다."><LiveMarketQuote id={kospiEstimateId} summary /></ErrorBoundary></li>
    <li className="market-headline-estimate"><span className="market-headline-label">USD/KRW</span><ErrorBoundary message="USD/KRW 정보를 표시할 수 없습니다."><HomeUsdKrw /></ErrorBoundary></li>
    <MarketClocks />
  </ul>
}
