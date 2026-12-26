import { useState, useSyncExternalStore } from 'react'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { instrumentName } from '../../lib/personal/api'
import { useAssetNews } from './market-news'
import { useMarketSides } from './market-sides-context'
import { NewsLine, OpenFiling } from './NewsLine'
import { useOpenFiling } from './use-open-filing'

const wide = () => window.matchMedia('(min-width: 1024px)')
function subscribeWide(listener: () => void) {
  const query = wide()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
const step = 8

/** The lines about one asset under its chart, on a wide screen. `ruled`: a line of its own parts it from the chart. */
export function AssetNews({ assetId, name, ruled = false }: { assetId: string | undefined; name?: string; ruled?: boolean }) {
  const isWide = useSyncExternalStore(subscribeWide, () => wide().matches, () => false)
  return isWide && assetId && <div className="min-w-0 [--board-hover:color-mix(in_srgb,var(--ob-text)_4%,transparent)] [--board-line:var(--orne-border-03)] dark:[--board-line:var(--orne-border-31)]"><ErrorBoundary message="뉴스를 표시할 수 없습니다."><Lines assetId={assetId} name={name ?? instrumentName(assetId)} ruled={ruled} /></ErrorBoundary></div>
}
function Lines({ assetId, name, ruled }: { assetId: string; name: string; ruled: boolean }) {
  const { state, items, more, loadMore } = useAssetNews(assetId)
  const [reach, setReach] = useState({ assetId, count: step })
  const count = reach.assetId === assetId ? reach.count : step
  const filing = useOpenFiling(), { filings } = useMarketSides()
  const lines = items.slice(0, count)
  return <>
    {(state === 'read' || state === 'reading') && <section className={`@container pt-3 pb-3 ${ruled ? 'mt-4 border-t border-(--board-line)' : 'px-2'}`} aria-labelledby="asset-news-title">
      <h2 className="px-3 pb-2 text-[15px]! leading-5 font-[650]! tracking-[-.01em]!" id="asset-news-title">{name} 뉴스</h2>
      {state === 'read' && !items.length && <p className="px-3 pb-2 text-[14px] leading-5 text-muted">최근 뉴스가 없어요.</p>}
      {items.length > 0 && <div className={state === 'reading' ? 'invisible' : undefined}>
        {/* A last line without a neighbour takes both columns. */}
        <ul className="grid grid-cols-1 gap-x-2 px-1 @min-[640px]:grid-cols-2 @min-[640px]:[&>:last-child:nth-child(odd)]:col-span-2" aria-label="종목 뉴스 목록">{lines.map(item => <NewsLine key={item.id} item={item} about={assetId} filing={filing.search(item.id)} />)}</ul>
        {(items.length > count || more) && <button type="button" className="mt-1 min-h-9 w-full rounded-[7px] text-[13px] font-medium text-muted hover:bg-(--board-hover)" onClick={() => {
          setReach({ assetId, count: count + step })
          if (items.length < count + step) void loadMore()
        }}>더 보기</button>}
      </div>}
    </section>}
    {!filings && <OpenFiling filing={filing} items={items} about={assetId} />}
  </>
}
