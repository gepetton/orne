import { preIpo } from '../home-overview'
import { marketBinding } from '../market/api'
import { listedEquities } from '../market/listed-equities'
import { listedMetals } from '../market/listed-metals'
import { markets } from '../market-data'

// Frozen Arena rules identify the underlying by instrument, independently of settlement currency.
const openingInstruments = new Set(listedEquities.map(asset => `binance:${asset.symbol}USDT`))
const equities = markets.filter(asset => asset.category === 'korea' || asset.category === 'us')
for (const asset of [...equities, ...preIpo]) {
  const binding = marketBinding(asset.id)
  if (binding) openingInstruments.add(binding.instrumentId)
}

type ArenaIdentity = { instrumentId: string; assetId?: string; assetCategory?: string | null }

const metalContractSizes = new Map<string, string>(listedMetals.map(asset => [
  `binance:${asset.symbol}USDT`, `1${asset.contractUnit.ko}`,
]))

export const arenaMetalContractSize = (product: ArenaIdentity) => metalContractSizes.get(product.instrumentId)

export function isArenaOpeningProduct(product: ArenaIdentity) {
  if (arenaMetalContractSize(product)) return false
  if (product.assetCategory != null) {
    return product.assetCategory === 'equity' && product.assetId !== 'iwm' && product.instrumentId !== 'binance:IWMUSDT'
  }
  // Older snapshots only include the frozen instrument identity.
  return openingInstruments.has(product.instrumentId)
}

export function isArenaFuturesOpeningProduct(product: ArenaIdentity) {
  if (arenaMetalContractSize(product)) return product.assetCategory == null || product.assetCategory === 'commodity'
  return isArenaOpeningProduct(product)
}

export const isArenaSellOnlyProduct = (product: ArenaIdentity) =>
  !isArenaOpeningProduct(product) && product.instrumentId !== 'binance:IWMUSDT'
