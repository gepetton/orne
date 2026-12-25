import { listedEquities } from './market/listed-equities'
import { listedMetals } from './market/listed-metals'
import { bitgetEquity, type BitgetEquity } from './market/bitget-equities'
import Decimal from 'decimal.js'
import { indicators, preIpo, sampleUsdtToUsd } from './home-overview'
import type { OverviewItem } from './home-overview'
import { displayRate, formatNumber, macroIndicators, marketCurrency, markets } from './market-data'
import type { Locale, Market, Period } from './market-data'
import type { TextKey } from './preferences-context'
import en from '../locales/en.json' with { type: 'json' }
import ko from '../locales/ko.json' with { type: 'json' }
import indexFixture from '../data/market-indices.json' with { type: 'json' }
import type { OrneIconName } from '../shared/icons/OrneIcon'

const indexIcons: Record<string, OrneIconName> = {
  'demo-sp500': 'market-index', 'demo-nasdaq100': 'market-index', 'demo-kospi': 'market-index',
  'demo-russell2000': 'market-index',
  'demo-usd-krw': 'dollar-index', 'demo-jpy-krw': 'dollar-index', 'demo-eur-krw': 'dollar-index', 'demo-cny-krw': 'dollar-index',
}
const macroIcons: Record<string, OrneIconName> = {
  'demo-us-cpi-yoy': 'cpi-basket', 'demo-us-core-cpi-yoy': 'cpi-basket', 'demo-kr-cpi-yoy': 'cpi-basket',
  'demo-us-pce-yoy': 'pce-wallet', 'demo-us-core-pce-yoy': 'pce-wallet',
  'demo-us-unemployment': 'employment',
  'demo-bok-policy': 'policy-rate', 'demo-us-effr': 'short-rate', 'demo-us-sofr': 'short-rate',
}

export type AssetPeriod = Period | '1D' | '3M' | '6M' | 'ALL' | 'sample'
export interface DetailAsset {
  id: string
  name: Record<Locale, string>
  symbol: string
  icon: string
  category: TextKey
  unit: string
  currency: string
  decimals: number
  price: string
  previous: string
  rate: string
  changeUnit: '%' | 'bp' | '%p' | 'pt'
  basis?: TextKey
  market?: Market
  overview?: OverviewItem
  macro?: typeof macroIndicators[number]
  index?: typeof indexFixture.indices[number]
}

export const detailAssets: DetailAsset[] = [
  ...indexFixture.indices.map(index => ({
    id: index.id, name: index.name, symbol: index.symbol, icon: indexIcons[index.id] ?? 'market-index',
    category: index.category as TextKey, unit: index.unit, currency: index.unit, decimals: index.decimals,
    price: index.value, previous: index.previous, rate: '1', changeUnit: index.changeUnit as DetailAsset['changeUnit'],
    basis: index.basis as TextKey, index,
  })),
  ...markets.map(market => ({
    id: market.id, name: market.name, symbol: market.symbol, icon: market.symbol === 'GOLD' ? 'gold-bars' : market.symbol,
    category: (market.category === 'korea' ? 'koreanStocks' : market.category === 'us' ? 'usStocks' : market.category) as TextKey,
    unit: marketCurrency(market), currency: marketCurrency(market), decimals: market.displayDecimals ?? (marketCurrency(market) === 'KRW' ? 0 : 2),
    price: market.price, previous: market.prev24h, rate: displayRate(market), changeUnit: '%' as const, market,
  })),
  ...[...indicators, ...preIpo].map(overview => ({
    id: overview.id, name: overview.name,
    symbol: overview.symbol ?? overview.pair?.split('/')[0] ?? ({ 'wti-spot': 'WTI', 'brent-spot': 'BRENT', 'us-treasury-10y': 'US10Y', 'us-treasury-2y': 'US2Y', 'us-treasury-30y': 'US30Y', 'us-treasury-5y': 'US5Y' }[overview.id] ?? overview.id),
    icon: overview.icon ?? (overview.kind === 'oil' ? 'oil-barrel' : overview.kind === 'yield' ? 'treasury' : overview.kind === 'gas' ? 'natural-gas' : overview.symbol ?? overview.pair?.split('/')[0] ?? 'market-index'),
    category: (overview.kind === 'stock' ? 'usStocks' : overview.kind === 'pre-ipo' ? 'preIpo' : overview.kind === 'oil' ? 'oilIndicator' : overview.kind === 'gas' ? 'naturalGasIndicator' : overview.kind === 'commodity' ? 'commodities' : 'treasuryIndicator') as TextKey,
    unit: overview.unit ?? (overview.kind === 'yield' ? '%' : overview.kind === 'oil' ? 'USD/bbl' : overview.kind === 'gas' ? 'USD/MMBtu' : 'USD'),
    currency: overview.kind === 'commodity' ? overview.unit ?? 'USD' : overview.kind === 'yield' ? '%' : 'USD', decimals: 2,
    price: overview.value, previous: overview.previous, rate: overview.pair?.endsWith('/USDT') ? sampleUsdtToUsd : '1',
    changeUnit: (overview.kind === 'yield' ? 'bp' : '%') as DetailAsset['changeUnit'],
    basis: overview.kind === 'commodity' ? 'commodityBasis' as const : overview.candidate ? 'candidateBasis' as const : overview.kind === 'gas' ? 'naturalGasBasis' as const : undefined, overview,
  })),
  ...macroIndicators.map(macro => ({
    id: macro.id, name: { en: en[macro.nameKey as keyof typeof en], ko: ko[macro.nameKey as keyof typeof ko] },
    symbol: macro.symbol, icon: macroIcons[macro.id] ?? 'market-pulse', basis: macro.basisKey as TextKey,
    category: macro.definitionKey as TextKey, unit: '%', currency: '%', decimals: macro.displayDecimals,
    price: macro.value, previous: String(macro.history.at(-2)), rate: '1',
    changeUnit: macro.changeUnit as DetailAsset['changeUnit'], macro,
  })),
]

export type MarketAssetIdentity = Pick<DetailAsset, 'id' | 'symbol' | 'name' | 'category' | 'icon' | 'market' | 'overview'>
type ListedAsset = ((typeof listedEquities | typeof listedMetals)[number] | BitgetEquity) & { market?: never; overview?: never }
export const marketPageAssets: (DetailAsset | ListedAsset)[] = [...detailAssets, ...listedEquities, ...listedMetals]
/** Any asset a market screen can draw. The Bitget stocks are not in `marketPageAssets`: a caller passes one only while the server lists it. */
export const marketAsset = (id: string): DetailAsset | ListedAsset | undefined => marketPageAssets.find(asset => asset.id === id) ?? bitgetEquity(id)

export function assetUnit(asset: Pick<DetailAsset, 'unit'>, locale: Locale) {
  if (asset.unit === 'score') return locale === 'ko' ? '점' : 'pts'
  return locale === 'ko' && asset.unit === 'KRW' ? '원' : locale === 'ko' && asset.unit === 'USD' ? '$' : asset.unit
}
export function assetPair(asset: DetailAsset) {
  if (asset.market?.sourceStatus === 'candidate') return asset.symbol
  return asset.market ? `${asset.symbol}/${asset.market.quote}` : asset.overview?.pair ?? asset.symbol
}
export function assetValue(asset: DetailAsset, value: string | number, locale: Locale, decimals = asset.decimals) {
  return formatNumber(new Decimal(value).times(asset.rate).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals), locale, decimals)
}
export function assetChange(asset: DetailAsset) {
  const value = new Decimal(asset.price), previous = new Decimal(asset.previous)
  return (asset.changeUnit === '%' ? value.div(previous).minus(1).times(100) : value.minus(previous).times(asset.changeUnit === 'bp' ? 100 : 1)).toDecimalPlaces(2).toNumber()
}
export function assetChangeLabel(asset: DetailAsset, locale: Locale) {
  const change = assetChange(asset)
  const unit = asset.changeUnit === '%p' && locale === 'en' ? 'pp' : asset.changeUnit === 'pt' && locale === 'ko' ? '점' : asset.changeUnit
  const decimals = ['bp', 'pt'].includes(asset.changeUnit) && Number.isInteger(change) ? 0 : 2
  return `${change < 0 ? '−' : change > 0 ? '+' : ''}${formatNumber(Math.abs(change), locale, decimals)}${unit === '%' ? '' : ' '}${unit}`
}
export function assetAbsoluteChange(asset: DetailAsset, locale: Locale) {
  if (asset.changeUnit !== '%') return assetChangeLabel(asset, locale)
  const delta = new Decimal(asset.price).minus(asset.previous)
  return `${delta.isNegative() ? '−' : delta.isPositive() ? '+' : ''}${assetValue(asset, delta.abs().toFixed(), locale)}`
}
export function relatedAssets(asset: DetailAsset) {
  const others = detailAssets.filter(item => item.id !== asset.id)
  const market = asset.market
  if (market) return others.filter(item => item.market).sort((a, b) => Number(b.market?.category === market.category) - Number(a.market?.category === market.category)).slice(0, 3)
  if (asset.category === 'currenciesFx') return others.filter(item => item.category === 'currenciesFx').slice(0, 3)
  if (asset.index) return others.filter(item => item.index || item.symbol === 'GOLD').slice(0, 3)
  if (asset.overview?.kind === 'commodity') return others.filter(item => item.overview?.kind === 'commodity' || item.symbol === 'GOLD').slice(0, 3)
  if (asset.overview?.kind === 'oil' || asset.overview?.kind === 'gas') return [...others.filter(item => item.overview?.kind === 'oil' || item.overview?.kind === 'gas').slice(0, 3), ...others.filter(item => item.symbol === 'GOLD').slice(0, 1)]
  // Show comparable series/contracts first, followed by the other macro context.
  const peers = others.filter(item => asset.macro ? item.macro : item.overview?.kind === asset.overview?.kind)
  if (asset.symbol === 'COREPCE') peers.sort((a, b) => Number(b.symbol === 'PCE') - Number(a.symbol === 'PCE'))
  const context = others.filter(item => !peers.includes(item) && (asset.overview?.kind === 'pre-ipo' ? item.market?.category === 'us' || item.market?.category === 'korea' : item.overview?.kind === 'yield' || item.overview?.kind === 'oil' || item.macro))
  return [...peers, ...context].slice(0, 3)
}
