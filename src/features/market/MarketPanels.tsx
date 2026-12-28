import type { ReactNode } from 'react'
import { MarketDataProvider } from '../../lib/market/context'
import { optionalEquity } from '../../lib/market/optional-equities'

/** A stock the server can add or withdraw reads its own quote, so the list around it keeps the prices it has. */
export function ServedQuote({ id, children }: { id: string; children: ReactNode }) {
  return optionalEquity(id) ? <MarketDataProvider marketDisplay lazy ids={[id]}>{children}</MarketDataProvider> : children
}
