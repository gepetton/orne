import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MarketDataProvider } from '../../lib/market/context'
import { personalAsset, tradingSymbol } from '../../lib/personal/api'
import { LiveMarketQuote } from '../../features/market/LiveMarketQuote'
import { QuoteSkeleton } from '../ui/QuoteSkeleton'
import { TradingInstrumentIcon } from './TradingInstrumentIcon'

type Instrument = { id: string; code: string; marketId: string; instrumentId?: string }

type Props<T extends Instrument> = {
  products: readonly T[]
  selectedId?: string
  onSelect: (id: string) => void
  note?: (product: T) => string | undefined
  empty: boolean
  futures?: boolean
  children: ReactNode
}

export function TradingInstrumentList<T extends Instrument>({
  products, selectedId, onSelect, note, empty, futures = false, children,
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
  return <MarketDataProvider ids={rows.flatMap(({ asset }) => asset ? [asset.id] : [])} marketDisplay>
    <aside className="terminal-market min-w-0 self-stretch" aria-label={futures ? '선물 거래 종목' : '거래 종목'}>
      <div className="terminal-market-label items-center text-(--terminal-muted)"><span>{futures ? '선물 종목' : '거래 가능 종목'}</span></div>
      <ul className="terminal-instruments" data-scrolling={scrolling} onScroll={revealScrollbar}>{rows.map(({ product, asset }) => {
        const name = asset?.name.ko ?? product.code
        const symbol = tradingSymbol(product)
        const detail = note?.(product)
        return <li key={product.id}><button type="button" aria-pressed={product.id === selectedId} onClick={() => onSelect(product.id)}>
          <TradingInstrumentIcon marketId={product.marketId} />
          <span className="terminal-instrument-name min-w-0" title={name}>
            <span className="terminal-instrument-heading flex flex-wrap items-baseline"><strong>{name}</strong>{symbol && <small>{symbol}</small>}</span>
            {detail && <small>{detail}</small>}
          </span>
          <span className="terminal-instrument-quote">{asset ? <LiveMarketQuote id={asset.id} compact /> : <QuoteSkeleton status="unavailable" />}</span>
        </button></li>
      })}</ul>
      {empty && !products.length && <p className="terminal-search-empty">{futures ? '등록된 선물 상품이 없습니다.' : '등록된 거래 상품이 없습니다.'}</p>}
      {children}
    </aside>
  </MarketDataProvider>
}
