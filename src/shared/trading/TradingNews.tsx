import { AssetNews } from '../../features/market/AssetNews'

/** The chart and the order ticket end on one line, which runs to the end of the page; the news has the whole width under it. */
export function TradingNews({ assetId }: { assetId: string | undefined }) {
  return <div className="col-span-2 col-start-2 row-start-2 mr-[calc(-1*var(--trade-gap,0px))] hidden min-w-0 self-stretch border-t border-(--terminal-line) lg:block [&_section]:pr-0"><AssetNews assetId={assetId} /></div>
}
