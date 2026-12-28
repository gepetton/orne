import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { marketAsset, type MarketAssetIdentity } from '../../lib/detail-assets'
import { MarketDataProvider } from '../../lib/market/context'
import { optionalEquity } from '../../lib/market/optional-equities'
import { useServedEquities } from '../../lib/market/served-equities'
import { QuoteVisibilityContext, useQuoteViewport } from '../../lib/market/visible-quotes'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { marketPath } from '../../lib/site/page-paths'
import { LiveMarketQuote } from './LiveMarketQuote'
import './market-tape.css'

const assets = [
  'demo-smsn-usdc', 'demo-sk-hynix', 'demo-nvda-usdc', 'demo-btc-usdc', 'demo-gold-usdc', 'demo-tsla-usdc', 'demo-hyundai', 'demo-aapl-usdc', 'micron', 'wti-spot', 'demo-eth-usdc',
  'demo-naver', 'demo-msft-usdc', 'sandisk', 'qqq', 'demo-soxl-usd', 'silver-spot', 'spy', 'demo-amzn-usdc', 'demo-xrp-usdc', 'kodex-200', 'henry-hub-gas',
].map(marketAsset).filter(asset => asset !== undefined)
/** Without the stocks the server does not list. */
function useTapeAssets() {
  const { equities } = useServedEquities()
  return assets.filter(asset => { const optional = optionalEquity(asset.id); return !optional || equities.includes(optional) })
}
/** Such a stock reads its own quote. It is always wanted here, as the anchors make the others. */
function TapeQuote({ id, children }: { id: string; children: ReactNode }) {
  return optionalEquity(id) ? <MarketDataProvider marketDisplay ids={[id]}>{children}</MarketDataProvider> : children
}

/** Stands still for a price that moves by, so its subscription does not start and stop with every round. */
function TapeAnchor({ id }: { id: string }) {
  const anchor = useRef<HTMLElement>(null)
  useQuoteViewport(id, anchor)
  return <i ref={anchor} className="size-px" />
}

/** The same items twice, half a round apart: each set goes back to the right only when it has left the window, so nothing in view ever jumps. Only the first set is read out and reached by keyboard. */
function TapeItems({ assets, copy = false }: { assets: readonly MarketAssetIdentity[]; copy?: boolean }) {
  const { locale } = usePreferences()
  return <ul className={`col-start-1 row-start-1 flex animate-[market-tape_180s_linear_infinite] will-change-transform group-has-focus-visible/tape:[animation-play-state:paused] motion-reduce:animate-none ${copy ? 'motion-reduce:hidden' : '[animation-delay:-90s]'}`} aria-hidden={copy || undefined} aria-label={copy ? undefined : '실시간 시세'}>{assets.map(asset => <li key={asset.id} className="flex flex-none items-center gap-2 text-[13px] whitespace-nowrap">
    <ErrorBoundary message={`${asset.name[locale]} 시세를 표시할 수 없습니다.`}>
      <TapeQuote id={asset.id}><Link to={marketPath(asset.id)} className="flex h-full items-center gap-2 px-4 hover:bg-(--board-hover)" tabIndex={copy ? -1 : undefined}><span className="text-muted">{asset.name[locale]}</span><LiveMarketQuote id={asset.id} compact /></Link></TapeQuote>
    </ErrorBoundary>
  </li>)}</ul>
}

/** Under the header the prices move past. They stop only while the keyboard is on one of them. */
export function MarketTape() {
  const assets = useTapeAssets()
  return <div className="fixed inset-x-0 top-(--ob-header) z-20 flex h-(--board-tape) border-y border-(--board-line) bg-(--board-panel)">
    <div className="group/tape relative min-w-0 flex-1 overflow-hidden motion-reduce:[scrollbar-width:none] motion-reduce:overflow-x-auto motion-reduce:overflow-y-hidden">
      <span className="invisible absolute top-0 left-0 flex" aria-hidden="true">{assets.filter(asset => !optionalEquity(asset.id)).map(asset => <TapeAnchor key={asset.id} id={asset.id} />)}</span>
      <QuoteVisibilityContext value={undefined}><div className="grid h-full w-max"><TapeItems assets={assets} /><TapeItems assets={assets} copy /></div></QuoteVisibilityContext>
    </div>
  </div>
}
