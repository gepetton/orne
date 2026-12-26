import { useSyncExternalStore } from 'react'
import { marketBinding, type LiveQuote } from './api'
import type { MarketQuoteStore } from './state'

// The stores of the screens that stand now.
const stores = new Set<MarketQuoteStore>()
export function holdStore(store: MarketQuoteStore) {
  stores.add(store)
  return () => { stores.delete(store) }
}
const shows = (quote: LiveQuote) => quote.value !== null && !quote.delayed
function held(id: string) {
  for (const store of stores) if (shows(store.get(id))) return store.get(id)
  // The trading screens may call the same instrument by another id.
  const instrument = marketBinding(id)?.instrumentId
  if (instrument) for (const store of stores) for (const [other, quote] of store.entries()) if (shows(quote) && marketBinding(other)?.instrumentId === instrument) return quote
  return undefined
}
function everySecond(look: () => void) {
  const timer = setInterval(look, 1000)
  return () => clearInterval(timer)
}
/** The price some part of the page already receives. It only looks and asks for nothing: without one, or with a late one, there is none. */
export const useHeldQuote = (id: string) => useSyncExternalStore(everySecond, () => held(id))
