import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { MarketDataProvider } from '../../lib/market/context'
import { personalAsset, tradingSymbol } from '../../lib/personal/api'
import { LiveMarketQuote } from '../../features/market/LiveMarketQuote'
import { QuoteSkeleton } from '../ui/QuoteSkeleton'
import { InstrumentTabs } from './InstrumentTabs'
import { TradingPageControl } from './TradingPageControl'
import { TradingRail } from './TradingRail'
import { useInstrumentTab } from './use-instrument-tab'
import { usePhoneLayout } from './use-mobile-market'
import { TradingInstrumentIcon } from './TradingInstrumentIcon'

// The account and the holdings are one part; the line under them runs over the whole column and is stronger than the lines between columns.
const topPlace = '-mr-3 mb-2.5 flex min-h-0 flex-col border-b border-(--orne-surface-20) pr-3 lg:-mr-1 lg:pr-1 min-[96.0625rem]:-ml-3 min-[96.0625rem]:pl-3 dark:border-[color-mix(in_srgb,var(--orne-paper)_30%,var(--orne-dark-page))]'

type Instrument = { id: string; code: string; marketId: string; instrumentId?: string }

type Props<T extends Instrument> = {
  products: readonly T[]
  selectedId?: string
  onSelect: (id: string) => void
  note?: (product: T) => string | undefined
  empty: boolean
  /** Stands above the instruments. */
  top?: ReactNode
  /** What stands above is not known yet, so the instruments keep their place empty. */
  waiting?: boolean
  /** The list is read in pages. Beside the chart all of them are read, so that a group is never short of what is still unread. */
  pages?: Parameters<typeof TradingPageControl>[0]['data']
}

export function TradingInstrumentList<T extends Instrument>({
  products, selectedId, onSelect, note, empty, top, waiting, pages,
}: Props<T>) {
  const [scrolling, setScrolling] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  function revealScrollbar() {
    setScrolling(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setScrolling(false), 900)
  }
  const rows = products.map(product => ({ product, asset: personalAsset(product) }))
  const phone = usePhoneLayout(), list = useRef<HTMLUListElement>(null)
  const reading = !phone && !!pages && (pages.loading || pages.next !== null)
  // `more` waits for a read that runs and asks for one page at a time; after a failure the reader asks again.
  useEffect(() => { if (reading && pages && !pages.error) pages.more() })
  const { tabs, tab, choose, has } = useInstrumentTab(rows.map(({ asset }) => asset?.id), reading)
  return <MarketDataProvider ids={rows.flatMap(({ asset }) => asset ? [asset.id] : [])} marketDisplay>
    <TradingRail className="terminal-market" label="거래 종목">
      {top && <div className={topPlace}>{top}</div>}
      <div className={`terminal-market-label mt-0 flex-none items-center text-[13px] text-(--terminal-muted) md:-mt-1 md:mb-1 md:flex-wrap md:pr-5 md:text-[14px] md:font-[650] md:text-(--ob-text) ${waiting ? 'invisible' : ''}`}><span className="md:leading-7">거래 가능 종목</span>
        {!phone && tabs.length > 0 && <InstrumentTabs tabs={tabs} value={tab} onChoose={id => { choose(id); if (list.current) list.current.scrollTop = 0 }} />}</div>
      <ul ref={list} className={`terminal-instruments side-scroll ${waiting ? 'invisible' : ''}`} style={{ '--rows-kept': Math.min(rows.length, 5) } as CSSProperties} data-scrolling={scrolling} onScroll={revealScrollbar}>{rows.filter((_, index) => phone || has(index)).map(({ product, asset }) => {
        const name = asset?.name.ko ?? product.code
        const symbol = tradingSymbol(product)
        const detail = note?.(product)
        return <li key={product.id}><button type="button" aria-pressed={product.id === selectedId} onClick={() => onSelect(product.id)}>
          <TradingInstrumentIcon marketId={product.marketId} />
          <span className="terminal-instrument-name min-w-0" title={name}>
            <span className="terminal-instrument-heading flex flex-wrap items-baseline md:contents"><strong>{name}</strong>{symbol && <small>{symbol}</small>}</span>
            {detail && <small>{detail}</small>}
          </span>
          <span className="terminal-instrument-quote">{asset ? <LiveMarketQuote id={asset.id} compact /> : <QuoteSkeleton status="unavailable" />}</span>
        </button></li>
      })}</ul>
      {empty && !products.length && <p className="terminal-search-empty">등록된 거래 상품이 없습니다.</p>}
      {pages && <TradingPageControl data={pages} />}
    </TradingRail>
  </MarketDataProvider>
}
