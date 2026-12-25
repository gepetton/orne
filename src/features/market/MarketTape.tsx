import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { marketAsset } from '../../lib/detail-assets'
import { QuoteVisibilityContext, useQuoteViewport } from '../../lib/market/visible-quotes'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { LiveMarketQuote } from './LiveMarketQuote'

const assets = [
  'demo-smsn-usdc', 'demo-sk-hynix', 'demo-nvda-usdc', 'demo-btc-usdc', 'demo-gold-usdc', 'demo-tsla-usdc', 'demo-hyundai', 'demo-aapl-usdc', 'wti-spot', 'demo-eth-usdc',
  'demo-naver', 'demo-msft-usdc', 'qqq', 'demo-soxl-usd', 'silver-spot', 'spy', 'demo-amzn-usdc', 'demo-xrp-usdc', 'kodex-200', 'henry-hub-gas',
].map(marketAsset).filter(asset => asset !== undefined)

/** Stands still for a price that moves by, so its subscription does not start and stop with every round. */
function TapeAnchor({ id }: { id: string }) {
  const anchor = useRef<HTMLElement>(null)
  useQuoteViewport(id, anchor)
  return <i ref={anchor} />
}

/** The same items twice, one after the other, make the round seamless. Only the first set is read out and reached by keyboard. */
function TapeItems({ copy = false }: { copy?: boolean }) {
  const { locale } = usePreferences()
  return <ul aria-hidden={copy || undefined} aria-label={copy ? undefined : '실시간 시세'}>{assets.map(asset => <li key={asset.id}>
    <ErrorBoundary message={`${asset.name[locale]} 시세를 표시할 수 없습니다.`}>
      <Link to={`/markets/${asset.id}`} tabIndex={copy ? -1 : undefined}><span>{asset.name[locale]}</span><LiveMarketQuote id={asset.id} compact /></Link>
    </ErrorBoundary>
  </li>)}</ul>
}

/** Under the header the prices move past. They stop under the pointer. */
export function MarketTape() {
  return <div className="market-tape">
    <div className="market-tape-window">
      <span className="market-tape-anchors" aria-hidden="true">{assets.map(asset => <TapeAnchor key={asset.id} id={asset.id} />)}</span>
      <QuoteVisibilityContext value={undefined}><div className="market-tape-belt"><TapeItems /><TapeItems copy /></div></QuoteVisibilityContext>
    </div>
  </div>
}
