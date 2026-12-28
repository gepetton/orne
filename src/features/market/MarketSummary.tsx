import { useEffect, useState, useSyncExternalStore } from 'react'
import { kospiEstimateId } from '../../lib/market/kospi-estimate'
import { subscribeTabStream, tabStreamOpen } from '../../lib/market/tab-stream'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { HomeUsdKrw } from './HomeUsdKrw'
import { LiveMarketQuote } from './LiveMarketQuote'
import { marketHours, marketState } from './market-hours'

const stateNames = { pre: '프리마켓', open: '정규장', after: '애프터마켓', overnight: '데이마켓', closed: '마감', holiday: '휴장' }
const untilNames = { pre: '개장', open: '마감', after: '종료', overnight: '개장', closed: '개장', holiday: '개장' }
// The regular session is filled; those around it are open too, in a light tone of the same colour.
const openLook = 'bg-(--orne-accent-64) text-(color:--orne-paper)', aroundLook = 'bg-(--orne-accent-64)/10 text-(color:--orne-accent-64) dark:bg-(--orne-accent-64)/40 dark:text-(color:--orne-accent-18)', shutLook = 'bg-(--card-line) text-foreground/70'
const stateLooks = { pre: aroundLook, open: openLook, after: aroundLook, overnight: aroundLook, closed: shutLook, holiday: shutLook }
const label = 'text-[13px]/[18px] font-medium text-muted'
/** Whole minutes, rounded up, so the time that is left ends at the bell. */
function length(ms: number) {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60)
  if (days) return `${days}일${hours ? ` ${hours}시간` : ''}`
  return hours ? `${hours}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}` : `${minutes}분`
}

/** Both clocks change at the same moment, when the second does, and nothing but the clocks is drawn again. */
function useSecond() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const wait = () => { timer = setTimeout(tick, 1000 - Date.now() % 1000) }
    const tick = () => { clearTimeout(timer); setNow(Date.now()); if (!document.hidden) wait() }
    const seen = () => { if (!document.hidden) tick() }
    wait()
    document.addEventListener('visibilitychange', seen)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', seen) }
  }, [])
  return now
}
// On a line too short for everything the time that is left goes first.
const left = 'numerals text-[13px]/[18px] font-normal text-muted @max-[700px]:hidden'
// Rounded to whole pixels a bold 1 is narrower than the other digits, which moved the line with every second.
function MarketClock({ name, hours, now }: { name: string; hours: typeof marketHours.korea | typeof marketHours.us; now: number }) {
  const market = marketState(hours, now)
  const time = new Intl.DateTimeFormat('ko-KR', { timeZone: hours.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)
  return <div className="flex items-baseline gap-1.5 not-first:border-l not-first:border-(--card-line) not-first:pl-3">
    <span className={label}>{name}</span>
    {market && <strong data-state={market.state} className={`rounded-[4px] px-1.5 text-[12px]/[18px] font-semibold ${stateLooks[market.state]}`}>{stateNames[market.state]}</strong>}
    <time className="numerals inline-block w-[59px] text-[13px]/[18px] font-bold [text-rendering:geometricPrecision]">{time}</time>
    {market?.until !== undefined && <small className={left}>{untilNames[market.state]}까지 {length(market.until - now)}</small>}
  </div>
}
function MarketClocks() {
  const now = useSecond()
  return <div className="flex items-baseline gap-3"><MarketClock name="한국" hours={marketHours.korea} now={now} /><MarketClock name="뉴욕" hours={marketHours.us} now={now} /></div>
}

/** Green and breathing while the socket that brings the prices is open, grey and still otherwise. */
function LiveDot() {
  const open = useSyncExternalStore(subscribeTabStream, tabStreamOpen)
  return <i data-live={open || undefined} className="size-2 rounded-full bg-(--ob-text-muted) opacity-60 data-live:animate-[live-dot_1.6s_ease-in-out_infinite] data-live:bg-(--orne-live) data-live:opacity-100 motion-reduce:animate-none!" aria-hidden="true" />
}

const line = 'flex items-baseline justify-between gap-4 whitespace-nowrap', rate = 'flex items-baseline gap-1'
/** Above the board, in two lines: its title and whether each stock market is trading, then the notice, the index and the exchange rate. */
export function MarketSummary() {
  const { locale, t } = usePreferences()
  return <div className="@container grid gap-1.5 text-foreground">
    <div className={line}><div className="flex items-center gap-2"><h1 className="text-[22px]/[26px] font-bold tracking-[-.02em]">{locale === 'ko' ? '실시간 마켓' : 'Live market'}</h1><LiveDot /></div><MarketClocks /></div>
    <div className={line}>
      <p className={label}>{t('marketPriceNoticeShort')}</p>
      <ul className="market-rates flex items-baseline gap-4" aria-label="주요 시세">
        <li className={rate}><span className={label}>{locale === 'ko' ? '코스피' : 'KOSPI'}</span><ErrorBoundary message="코스피 정보를 표시할 수 없습니다."><LiveMarketQuote id={kospiEstimateId} summary /></ErrorBoundary></li>
        <li className={rate}><span className={label}>USD/KRW</span><ErrorBoundary message="USD/KRW 정보를 표시할 수 없습니다."><HomeUsdKrw /></ErrorBoundary></li>
      </ul>
    </div>
  </div>
}
