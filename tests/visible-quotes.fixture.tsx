import { createRoot } from 'react-dom/client'
import { requiredFixture } from './required-fixture'
import { MarketDataProvider } from '../src/lib/market/context'
import { useLiveQuote } from '../src/lib/market/state'
import { LiveMarketQuote } from '../src/features/market/LiveMarketQuote'

// A long lazy list plus an order and a detail provider that hold keys that also appear in the list.
const listIds = [
  'demo-nvda-usdc', 'demo-aapl-usdc', 'demo-tsla-usdc', 'demo-msft-usdc', 'demo-amzn-usdc', 'demo-soxl-usd',
  'demo-koru-usd', 'demo-btc-usdc', 'demo-eth-usdc', 'demo-sol-usdc', 'demo-xrp-usdc', 'demo-gold-usdc',
]
const orderId = 'demo-xrp-usdc'
const detailId = 'demo-eth-usdc'

export function Pinned({ id, label }: { id: string; label: string }) {
  const quote = useLiveQuote(id)
  return <output data-pinned={label}>{quote.value ?? 'loading'}</output>
}

createRoot(requiredFixture(document.getElementById('root'))).render(<>
  <aside style={{ position: 'fixed', top: 0, right: 0 }}>
    <MarketDataProvider ids={[orderId]}><Pinned id={orderId} label="order" /></MarketDataProvider>
    <MarketDataProvider ids={[detailId]}><Pinned id={detailId} label="detail" /></MarketDataProvider>
  </aside>
  <MarketDataProvider lazy ids={listIds}>
    {listIds.map(id => <section key={id} id={id} style={{ height: 600 }}><LiveMarketQuote id={id} /></section>)}
  </MarketDataProvider>
</>)
