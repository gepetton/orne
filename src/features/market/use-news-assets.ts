import { marketAsset } from '../../lib/detail-assets'
import { useServedEquities } from '../../lib/market/served-equities'
import { newsAssetId, type NewsItem } from './market-news'

/** The assets with a page that a line is about. */
export function useNewsAssets() {
  const { equities } = useServedEquities()
  const named = (assetId: string | null | undefined) => {
    const id = newsAssetId(assetId, equities.map(equity => equity.id))
    return id ? marketAsset(id) : undefined
  }
  const assetOf = (item: NewsItem) => named(item.assetId)
  const allOf = (item: NewsItem) => [...new Set([item.assetId, ...item.assetIds ?? []])].flatMap(assetId => named(assetId) ?? [])
  /** How many more than the first. */
  const othersOf = (item: NewsItem) => (item.assetIds ?? []).filter(assetId => assetId !== item.assetId && named(assetId)).length
  return { assetOf, allOf, othersOf }
}
