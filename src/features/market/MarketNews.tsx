import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { marketAsset } from '../../lib/detail-assets'
import { useServedEquities } from '../../lib/market/served-equities'
import { usePreferences } from '../../lib/preferences-context'
import { isNewsFlash, newsAssetId, newsTime, type NewsItem } from './market-news'

const seoulTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const latestFirst = (a: NewsItem, b: NewsItem) => b.publishedOn.localeCompare(a.publishedOn) || Date.parse(b.publishedAt ?? b.seenAt) - Date.parse(a.publishedAt ?? a.seenAt)

function NewsLine({ item }: { item: NewsItem }) {
  const { locale } = usePreferences()
  const { equities } = useServedEquities()
  const id = newsAssetId(item.assetId, equities.map(equity => equity.id))
  const asset = id ? marketAsset(id) : undefined
  const time = newsTime(item)
  return <li className="market-news-line">
    <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>
    <p>{time ? <time className="numerals" dateTime={time.toISOString()}>{seoulTime.format(time)}</time> : <time className="numerals" dateTime={item.publishedOn}>{item.publishedOn.slice(5).replace('-', '.')}</time>}
      <span className="market-news-source">{item.publisher}</span>{asset && <Link to={`/markets/${asset.id}`}>{asset.name[locale]}</Link>}</p>
  </li>
}

const groups = [{ id: 'all', label: '전체' }, { id: 'disclosure', label: '공시' }, { id: 'flash', label: '속보' }] as const
/** Newest first. Lines that arrive later wait behind a button, so the lines being read never move. */
export function MarketNews({ items, children }: { items: readonly NewsItem[]; children?: ReactNode }) {
  const [group, setGroup] = useState<typeof groups[number]['id']>('all')
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set())
  if (!known.size && items.length) setKnown(new Set(items.map(item => item.id)))
  const waiting = known.size ? items.filter(item => !known.has(item.id)).length : 0
  const shown = items.filter(item => known.has(item.id) && (group === 'all' || (group === 'flash') === isNewsFlash(item))).sort(latestFirst)
  return <aside className="market-news" aria-labelledby="market-news-title"><div className="market-panel">
    <div className="market-news-list">
      <header><h2 id="market-news-title">뉴스</h2>
        <div role="group" aria-label="글 종류">{groups.map(({ id, label }) => <button key={id} type="button" aria-pressed={group === id} onClick={() => { setGroup(id); list?.scrollTo({ top: 0 }) }}>{label}</button>)}</div>
      </header>
      {waiting > 0 && <button type="button" className="market-news-waiting" onClick={() => { setKnown(new Set(items.map(item => item.id))); setGroup('all'); list?.scrollTo({ top: 0 }) }}>새 글 {waiting}개</button>}
      {shown.length ? <ul ref={setList} tabIndex={0} aria-label="뉴스 목록">{shown.map(item => <NewsLine key={item.id} item={item} />)}</ul> : <p className="market-news-empty" role="status">아직 없어요</p>}
      {/* The terms of this source ask for the link wherever its lines are shown. */}
      {items.some(item => item.source === 'gdelt') && <a className="market-news-credit" href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">GDELT Project</a>}
    </div>
    {children}
  </div></aside>
}
