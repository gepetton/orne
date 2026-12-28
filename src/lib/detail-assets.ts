import { listedEquities } from './market/listed-equities'
import { listedMetals } from './market/listed-metals'
import { optionalEquity, type OptionalEquity } from './market/optional-equities'
import { indicators, preIpo } from './home-overview'
import type { OverviewItem } from './home-overview'
import { marketCurrency, markets } from './market-data'
import type { Locale, Market } from './market-data'
import type { TextKey } from './preferences-context'
import indexFixture from '../data/market-indices.json' with { type: 'json' }
import type { OrneIconName } from '../shared/icons/OrneIcon'

const indexIcons: Record<string, OrneIconName> = {
  'demo-kospi': 'market-index',
  'demo-usd-krw': 'dollar-index', 'demo-jpy-krw': 'dollar-index', 'demo-eur-krw': 'dollar-index', 'demo-cny-krw': 'dollar-index',
}
export interface DetailAsset {
  id: string
  name: Record<Locale, string>
  symbol: string
  icon: string
  category: TextKey
  unit: string
  currency: string
  decimals: number
  rate: string
  market?: Market
  overview?: OverviewItem
}

export const detailAssets: DetailAsset[] = [
  ...indexFixture.indices.map(index => ({
    id: index.id, name: index.name, symbol: index.symbol, icon: indexIcons[index.id] ?? 'market-index',
    category: index.category as TextKey, unit: index.unit, currency: index.unit, decimals: index.decimals,
    rate: '1',
  })),
  ...markets.map(market => ({
    id: market.id, name: market.name, symbol: market.symbol, icon: market.symbol === 'GOLD' ? 'gold-bars' : market.symbol,
    category: (market.category === 'korea' ? 'koreanStocks' : market.category === 'us' ? 'usStocks' : market.category) as TextKey,
    unit: marketCurrency(market), currency: marketCurrency(market), decimals: market.displayDecimals ?? (marketCurrency(market) === 'KRW' ? 0 : 2),
    rate: '1', market,
  })),
  ...[...indicators, ...preIpo].map(overview => ({
    id: overview.id, name: overview.name,
    symbol: overview.symbol ?? overview.pair?.split('/')[0] ?? ({ 'wti-spot': 'WTI', 'brent-spot': 'BRENT' }[overview.id] ?? overview.id),
    icon: overview.icon ?? (overview.kind === 'oil' ? 'oil-barrel' : overview.kind === 'gas' ? 'natural-gas' : overview.symbol ?? overview.pair?.split('/')[0] ?? 'market-index'),
    category: (overview.kind === 'stock' ? 'usStocks' : overview.kind === 'pre-ipo' ? 'preIpo' : overview.kind === 'oil' ? 'oilIndicator' : overview.kind === 'gas' ? 'naturalGasIndicator' : 'commodities') as TextKey,
    unit: overview.unit ?? (overview.kind === 'oil' ? 'USD/bbl' : overview.kind === 'gas' ? 'USD/MMBtu' : 'USD'),
    currency: overview.kind === 'commodity' ? overview.unit ?? 'USD' : 'USD', decimals: 2,
    rate: '1', overview,
  })),
]

export type MarketAssetIdentity = Pick<DetailAsset, 'id' | 'symbol' | 'name' | 'category' | 'icon' | 'market' | 'overview'>
type ListedAsset = ((typeof listedEquities | typeof listedMetals)[number] | OptionalEquity) & { market?: never; overview?: never }
export const marketPageAssets: (DetailAsset | ListedAsset)[] = [...detailAssets, ...listedEquities, ...listedMetals]
/** Any asset a market screen can draw. The optional stocks are not in `marketPageAssets`: a caller passes one only while the server lists it. */
export const marketAsset = (id: string): DetailAsset | ListedAsset | undefined => marketPageAssets.find(asset => asset.id === id) ?? optionalEquity(id)

export function assetUnit(asset: Pick<DetailAsset, 'unit'>, locale: Locale) {
  return locale === 'ko' && asset.unit === 'KRW' ? '원' : locale === 'ko' && asset.unit === 'USD' ? '$' : asset.unit
}
