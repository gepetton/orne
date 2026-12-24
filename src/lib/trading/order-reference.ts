import type { LiveQuote } from '../market/api'

/** The server's own reference price for orders. A delayed, retained or display-only value is not one. */
export function orderReferencePrice(quote: LiveQuote, currency: string) {
  return quote.currency === currency && !quote.delayed && !quote.domesticMarket && ['single_market', 'degraded'].includes(quote.status) ? quote.value : null
}
