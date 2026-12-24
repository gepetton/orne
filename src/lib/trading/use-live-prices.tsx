import { createContext, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MarketContext, type MarketQuoteStore } from '../market/state'
import { LivePrices, type Followed } from './live-prices'

/** Arena: the instrument open in the chart is quoted by the chart's own store, unless the chart shows a display price. */
export const HoldingChartContext = createContext<{ id?: string; store: MarketQuoteStore } | null>(null)
const PricesContext = createContext(new LivePrices())

export function LivePricesProvider({ items, children }: { items: readonly Followed[]; children: ReactNode }) {
  const [prices] = useState(() => new LivePrices())
  const list = useContext(MarketContext), chart = useContext(HoldingChartContext)
  const selected = chart?.id, store = chart?.store
  // The holdings are reread every few seconds; follow again only when what is followed changes.
  const signature = JSON.stringify(items.map(({ id, currency, inWon, seed }) => ({ id, currency, inWon, seed: seed && !prices.get(id).rate ? seed : undefined })))
  useLayoutEffect(() => prices.follow(JSON.parse(signature) as Followed[], id => id.replace('|KRW', '') === selected && store ? store : list), [prices, signature, selected, store, list])
  return <PricesContext.Provider value={prices}>{children}</PricesContext.Provider>
}

/** The last price of one instrument; only its own quotes redraw the reader. */
export function useLivePrice(id: string) {
  const prices = useContext(PricesContext)
  const subscribe = useCallback((listener: () => void) => prices.subscribe(id, listener), [prices, id])
  const snapshot = () => prices.get(id)
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** For totals: redraws the reader when any holding moves. */
export function useLivePrices() {
  const prices = useContext(PricesContext)
  const subscribe = useCallback((listener: () => void) => prices.subscribe(null, listener), [prices])
  const snapshot = () => prices.version
  useSyncExternalStore(subscribe, snapshot, snapshot)
  return (id: string) => prices.get(id)
}
