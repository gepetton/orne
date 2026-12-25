import Decimal from 'decimal.js'
import { preIpo } from '../home-overview'
import { marketBinding } from '../market/api'
import { listedEquities } from '../market/listed-equities'
import { isBitgetInstrument } from '../market/bitget-equities'
import { metalContractUnit } from '../market/listed-metals'
import { markets } from '../market-data'
import { personalAsset, personalQuantityUnit } from '../personal/api'

// Frozen Arena rules identify the underlying by instrument, independently of settlement currency.
const openingInstruments = new Set(listedEquities.map(asset => `binance:${asset.symbol}USDT`))
const equities = markets.filter(asset => asset.category === 'korea' || asset.category === 'us')
for (const asset of [...equities, ...preIpo]) {
  const binding = marketBinding(asset.id)
  if (binding) openingInstruments.add(binding.instrumentId)
}

type ArenaIdentity = { instrumentId: string; assetId?: string; assetCategory?: string | null }
type ArenaProduct = ArenaIdentity & { currency: string; quantityStep: string }

/** What one spot unit of gold, silver or copper stands for. */
export const arenaSpotMetalSize = (product: ArenaIdentity) => {
  const unit = metalContractUnit(product.instrumentId)
  return unit && `1${unit.ko}`
}

/** Spot quantities of metals read as ounces and pounds, never as contracts. */
export function arenaSpotUnit(product: { marketId: string; unit?: string }) {
  const unit = metalContractUnit(personalAsset(product)?.id ?? '')?.ko
  return unit === '트로이온스' ? '온스' : unit ?? personalQuantityUnit(product)
}

// Samsung, SK hynix and Hyundai quoted in won on Hyperliquid only ever priced futures.
const futuresOnlyWon = new Set(['hyperliquid:xyz:SMSN', 'hyperliquid:xyz:SKHX', 'hyperliquid:xyz:HYUNDAI'])

/** The server refuses spot orders for the rules that only priced futures; whole-unit metals are spot. */
export function isArenaOpeningProduct(product: ArenaProduct) {
  if (isBitgetInstrument(product.instrumentId)) return false
  if (arenaSpotMetalSize(product)) {
    return (product.assetCategory == null || product.assetCategory === 'commodity') && new Decimal(product.quantityStep).eq(1)
  }
  if (product.currency === 'KRW' && futuresOnlyWon.has(product.instrumentId)) return false
  if (product.assetCategory != null) {
    return product.assetCategory === 'equity' && product.assetId !== 'iwm' && product.instrumentId !== 'binance:IWMUSDT'
  }
  // Older snapshots only include the frozen instrument identity.
  return openingInstruments.has(product.instrumentId)
}

export const isArenaSellOnlyProduct = (product: ArenaProduct) =>
  !isArenaOpeningProduct(product) && product.instrumentId !== 'binance:IWMUSDT'
