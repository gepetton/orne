import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { marketAsset } from '../../lib/detail-assets'
import { QuoteVisibilityContext, useQuoteViewport } from '../../lib/market/visible-quotes'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { marketPath } from '../../lib/site/page-paths'
import { LiveMarketQuote } from './LiveMarketQuote'
import './market-tape.css'

const assets = [
  'demo-smsn-usdc', 'demo-sk-hynix', 'demo-nvda-usdc', 'demo-btc-usdc', 'demo-gold-usdc', 'demo-tsla-usdc', 'demo-hyundai', 'demo-aapl-usdc', 'wti-spot', 'demo-eth-usdc',
  'demo-naver', 'demo-msft-usdc', 'qqq', 'demo-soxl-usd', 'silver-spot', 'spy', 'demo-amzn-usdc', 'demo-xrp-usdc', 'kodex-200', 'henry-hub-gas',
].map(marketAsset).filter(asset => asset !== undefined)

/** Stands still for a price that moves by, so its subscription does not start and stop with every round. */
function TapeAnchor({ id }: { id: string }) {
  const anchor = useRef<HTMLElement>(null)
  useQuoteViewport(id, anchor)
  return <i ref={anchor} className="size-px" />
}

/** The same items twice, half a round apart: each set goes back to the right only when it has left the window, so nothing in view ever jumps. Only the first set is read out and reached by keyboard. */
function TapeItems({ copy = false }: { copy?: boolean }) {
  const { locale } = usePreferences()
  return <ul className={`col-start-1 row-start-1 flex animate-[market-tape_180s_linear_infinite] will-change-transform group-has-focus-visible/tape:[animation-play-state:paused] motion-reduce:animate-none ${copy ? 'motion-reduce:hidden' : '[animation-delay:-90s]'}`} aria-hidden={copy || undefined} aria-label={copy ? undefined : '실시간 시세'}>{assets.map(asset => <li key={asset.id} className="flex flex-none items-center gap-2 text-[13px] whitespace-nowrap">
    <ErrorBoundary message={`${asset.name[locale]} 시세를 표시할 수 없습니다.`}>
      <Link to={marketPath(asset.id)} className="flex h-full items-center gap-2 px-4 hover:bg-(--board-hover)" tabIndex={copy ? -1 : undefined}><span className="text-muted">{asset.name[locale]}</span><LiveMarketQuote id={asset.id} compact /></Link>
    </ErrorBoundary>
  </li>)}</ul>
}

/** Under the header the prices move past. They stop only while the keyboard is on one of them. */
export function MarketTape() {
  return <div className="fixed inset-x-0 top-(--ob-header) z-20 flex h-(--board-tape) border-y border-(--board-line) bg-(--board-panel)">
    <div className="group/tape relative min-w-0 flex-1 overflow-hidden motion-reduce:[scrollbar-width:none] motion-reduce:overflow-x-auto motion-reduce:overflow-y-hidden">
      <span className="invisible absolute top-0 left-0 flex" aria-hidden="true">{assets.map(asset => <TapeAnchor key={asset.id} id={asset.id} />)}</span>
      <QuoteVisibilityContext value={undefined}><div className="grid h-full w-max"><TapeItems /><TapeItems copy /></div></QuoteVisibilityContext>
    </div>
  </div>
}
