// Prices and history come from the market API. A missing quote has no local substitute.
export const listedMetals = [
  { id: 'silver-spot', symbol: 'XAG', name: { ko: '은', en: 'Silver' }, category: 'commodities', icon: 'silver-ingot', decimals: 2, contractUnit: { ko: '트로이온스', en: 'troy ounce' } },
  { id: 'copper-spot', symbol: 'COPPER', name: { ko: '구리', en: 'Copper' }, category: 'commodities', icon: 'copper-coil', decimals: 3, contractUnit: { ko: '파운드', en: 'pound' } },
] as const

export function listedMetal(id: string) {
  return listedMetals.find(market => id === market.id || id === `binance:${market.symbol}USDT`)
}

/** What one quoted contract holds. Gold is listed apart from these metals but trades by the same ounce. */
export function metalContractUnit(id: string) {
  return id === 'binance:XAUUSDT' ? listedMetals[0].contractUnit : listedMetal(id)?.contractUnit
}

export function marketPriceDecimals(id: string, currency: string) {
  if (currency === 'KRW') return 0
  return listedMetal(id)?.decimals ?? 2
}
