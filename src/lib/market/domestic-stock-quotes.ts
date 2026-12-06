import { marketBinding } from './api'
import { domesticStockNames } from './domestic-stock-view-format'

export function domesticMarketInstrument(id: string) {
  const instrument = marketBinding(id)?.instrumentId
  return instrument && domesticStockNames.has(instrument) ? instrument : null
}
export function domesticPriceAttribution(hyperliquid: boolean, fxSource?: 'open_exchange_rates') {
  const hourly = fxSource === 'open_exchange_rates'
  const provider = hourly ? 'Open Exchange Rates' : 'Exchangerate.dev'
  const contract = hyperliquid ? 'Hyperliquid 선물 호가 중간값 × Binance USDC/USD' : '바이낸스 주식 무기한선물 가격 × 바이낸스 USDT/USD'
  return {
    formula: `${contract} × ${provider} USD/KRW${hourly ? ' (시간당)' : ''}`,
    source: `${hyperliquid ? 'Hyperliquid · ' : ''}Binance · ${provider}${hourly ? ' · 시간당' : ''}`,
    sourceUrl: hourly ? 'https://openexchangerates.org/' : hyperliquid ? 'https://hyperliquid.xyz/' : 'https://exchangerate.dev',
    timeLabel: hourly ? '환율 게시' : '환율 관측',
  }
}
export const marketTimeKst = (time: string) => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).format(new Date(time)) + ' KST'
