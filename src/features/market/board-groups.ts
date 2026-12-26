import { marketPageAssets, type MarketAssetIdentity } from '../../lib/detail-assets'
import { useServedEquities } from '../../lib/market/served-equities'
import { bitgetEquities } from '../../lib/market/bitget-equities'
import { marketBinding } from '../../lib/market/api'

export type BoardGroup = 'domestic' | 'overseas' | 'etf' | 'commodities' | 'crypto'
export type BoardGroups = Record<BoardGroup, MarketAssetIdentity[]>

const pick = (ids: readonly string[]): MarketAssetIdentity[] => ids.map(id => marketPageAssets.find(asset => asset.id === id)).filter(asset => asset !== undefined)
const domestic = pick(['demo-smsn-usdc', 'demo-sk-hynix', 'demo-hyundai', 'demo-naver', 'lg-electronics', 'hanmi-semiconductor', 'samsung-electro-mechanics'])
const groups = {
  overseas: pick(['demo-nvda-usdc', 'demo-aapl-usdc', 'demo-tsla-usdc', 'demo-msft-usdc', 'demo-amzn-usdc', 'anthropic-pre-ipo', 'openai-pre-ipo', 'demo-spacex-candidate']),
  etf: pick(['demo-soxl-usd', 'demo-koru-usd', 'soxs', 'spy', 'qqq', 'tqqq', 'sqqq', 'kodex-200']),
  commodities: pick(['wti-spot', 'brent-spot', 'demo-gold-usdc', 'henry-hub-gas', 'silver-spot', 'copper-spot']),
  crypto: pick(['demo-btc-usdc', 'demo-eth-usdc', 'demo-sol-usdc', 'demo-xrp-usdc']),
}

/** Every price the board subscribes to at once. The Bitget stocks read their own through `ServedQuote`. */
export const boardAssetIds = [domestic, ...Object.values(groups)].flat().map(asset => asset.id)

/** The groups with the stocks the server has opened. */
export function useBoardGroups(): BoardGroups {
  const { equities } = useServedEquities()
  return { ...groups, domestic: [...domestic, ...equities] }
}

const groupByInstrument = new Map(Object.entries({ ...groups, domestic: [...domestic, ...bitgetEquities] })
  .flatMap(([group, assets]) => assets.map(asset => [marketBinding(asset.id)?.instrumentId, group as BoardGroup] as const)))
/** The group an instrument stands in on the market. */
export const boardGroupOf = (instrumentId: string) => groupByInstrument.get(instrumentId)
