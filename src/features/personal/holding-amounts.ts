import type { Product, Valuation, ValuationSummary } from '../../lib/personal/api'
import { holdingQuoteId, practiceTotals, valuedHolding } from '../../lib/personal/live-holdings'
import { isHalted } from '../../lib/trading/halt'
import { useLivePrice, useLivePrices } from '../../lib/trading/use-live-prices'
import type { HoldingAmounts } from '../../shared/trading/HoldingValues'

export type LiveHoldingProps = { valuation: Valuation; priceTick?: string | null }
/** The amounts of one holding, the same wherever it is shown. */
export function useHolding({ valuation, priceTick }: LiveHoldingProps): HoldingAmounts {
  const { position: p, evidence } = valuation
  const live = useLivePrice(holdingQuoteId(p))
  return { currency: p.currency, priceTick, price: isHalted(evidence) && evidence?.price != null ? evidence.price : live.price?.toFixed(), ...valuedHolding(valuation, live) }
}
/** The totals added up from the rows, or the server's own. */
export function useHoldingTotals(valuations: readonly Valuation[], complete: boolean, summary?: ValuationSummary) {
  const shown = practiceTotals(valuations, complete, useLivePrices())
  return { shown, totals: shown ?? summary }
}

export function holdingProduct({ position, productId, sellOnlyProduct }: Valuation, products: Product[]) {
  return sellOnlyProduct ?? products.find(item => item.currency === position.currency && (productId ? item.id === productId : item.marketId === position.marketId))
}
