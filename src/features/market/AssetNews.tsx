import { useState, useSyncExternalStore } from 'react'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { useAssetNews } from './market-news'
import { NewsLine, OpenFiling } from './NewsLine'
import { useOpenFiling } from './use-open-filing'

const wide = () => window.matchMedia('(min-width: 1024px)')
function subscribeWide(listener: () => void) {
  const query = wide()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
const firstLines = 3, moreLines = 10

/** What is new about the chosen asset, under its chart. It has a row of its own, so the order ticket beside the chart keeps its height. */
export function AssetNews({ assetId }: { assetId: string | undefined }) {
  const isWide = useSyncExternalStore(subscribeWide, () => wide().matches, () => false)
  return isWide && <div className="col-start-2 row-start-2 min-w-0 [--board-hover:color-mix(in_srgb,var(--ob-text)_4%,transparent)] [--board-line:var(--terminal-line)]"><ErrorBoundary message="뉴스를 표시할 수 없습니다."><Lines assetId={assetId} /></ErrorBoundary></div>
}
function Lines({ assetId }: { assetId: string | undefined }) {
  const { items, current, more, loadMore } = useAssetNews(assetId)
  const [reach, setReach] = useState({ assetId, count: firstLines })
  const count = reach.assetId === assetId ? reach.count : firstLines
  const filing = useOpenFiling()
  return <>
    {items.length > 0 && <section className="-mx-px border-x border-t border-(--terminal-line) px-2 py-3" aria-labelledby="asset-news-title">
      <div className={current ? undefined : 'invisible'}>
        <h2 className="px-3 pb-1 text-[15px] leading-5 font-[650] tracking-[-.01em]" id="asset-news-title">뉴스</h2>
        <ul aria-label="종목 뉴스 목록">{items.slice(0, count).map(item => <NewsLine key={item.id} item={item} about={assetId} filing={filing.search(item.id)} />)}</ul>
        {(items.length > count || more) && <button type="button" className="mt-1 min-h-9 w-full rounded-[7px] text-[13px] font-medium text-muted hover:bg-(--board-hover)" onClick={() => {
          setReach({ assetId, count: count + moreLines })
          if (items.length < count + moreLines) void loadMore()
        }}>더 보기</button>}
        {items.some(item => item.source === 'gdelt') && <a className="block px-3 pt-1 text-[12px] leading-[18px] text-muted" href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">GDELT Project</a>}
      </div>
    </section>}
    <OpenFiling filing={filing} items={items} />
  </>
}
