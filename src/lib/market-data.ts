import marketFixture from '../data/markets.json' with { type: 'json' }

export type Locale = 'en' | 'ko'
type DisplayCurrency = 'KRW' | 'USD'
export interface Market {
  id: string
  symbol: string
  name: Record<Locale, string>
  category: string
  displayDecimals?: number
}
export const markets: Market[] = marketFixture.markets
export function marketCurrency(market: Market): DisplayCurrency {
  return market.category === 'korea' ? 'KRW' : 'USD'
}
