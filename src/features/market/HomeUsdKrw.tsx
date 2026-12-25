import { useHomeFx } from '../../lib/market/home-fx'
import { AnimatedMarketPrice } from './AnimatedMarketPrice'

const homeFxObservedFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// The headline and the indicator tile read one shared store, so both show the same
// rate, comparison and source time.
export function HomeUsdKrw() {
  const { value, observedAt, change } = useHomeFx()
  const direction = change?.percent.startsWith('+') ? 'market-up' : change?.percent.startsWith('-') ? 'market-down' : ''
  const observed = observedAt ? `${homeFxObservedFormat.format(new Date(observedAt))} KST 관측` : ''
  return <span className="market-headline-quote" data-home-fx="" data-live-quote="demo-usd-krw" data-observed-at={observedAt ?? undefined}>
    <span className="market-headline-value numerals">{value === null ? '—' : <AnimatedMarketPrice value={String(value)} decimals={2} list />}</span>
    {change && <span data-home-fx-change="" data-baseline-date={change.baselineDate} className={`market-featured-change numerals ${direction}`}
      title={`${change.baselineDate} 뉴욕 17:00 마감 대비${observed ? ` · ${observed}` : ''}`}>
      {change.amount && <span data-home-fx-amount="">{change.amount} </span>}{change.percent}
    </span>}
  </span>
}
