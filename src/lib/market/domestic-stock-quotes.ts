import { marketBinding } from './api'
import { domesticStockNames } from './domestic-stock-view-format'

export function domesticMarketInstrument(id: string) {
  const instrument = marketBinding(id)?.instrumentId
  return instrument && domesticStockNames.has(instrument) ? instrument : null
}
export function domesticPriceAttribution(hyperliquid: boolean, fxSource?: 'open_exchange_rates') {
  const hourly = fxSource === 'open_exchange_rates'
  const provider = hourly ? 'Open Exchange Rates' : 'Exchangerate.dev'
  return {
    source: `${hyperliquid ? 'Hyperliquid · ' : ''}Binance · ${provider}${hourly ? ' · 시간당' : ''}`,
    sourceUrl: hourly ? 'https://openexchangerates.org/' : hyperliquid ? 'https://hyperliquid.xyz/' : 'https://exchangerate.dev',
  }
}
