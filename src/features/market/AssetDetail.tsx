import LiveAssetDetail from './LiveAssetDetail'
import type { marketPageAssets } from '../../lib/detail-assets'
import './asset-detail.css'

export function AssetDetail({ asset }: { asset: (typeof marketPageAssets)[number] }) {
  return <LiveAssetDetail key={asset.id} asset={asset} news />
}
