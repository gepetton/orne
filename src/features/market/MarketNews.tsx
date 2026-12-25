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
  return <li className="relative border-(--board-line) px-3 py-2 not-first:border-t hover:bg-(--board-hover)">
    <a className="line-clamp-2 text-[14px] leading-5 font-medium text-pretty underline-offset-3 after:absolute after:inset-0 hover:underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>
    <p className="mt-[3px] flex items-center gap-2 text-[13px] leading-[18px] whitespace-nowrap text-muted">{time ? <time className="numerals flex-none" dateTime={time.toISOString()}>{seoulTime.format(time)}</time> : <time className="numerals flex-none" dateTime={item.publishedOn}>{item.publishedOn.slice(5).replace('-', '.')}</time>}
      <span className="min-w-0 truncate">{item.publisher}</span>{asset && <Link className="relative z-1 max-w-[45%] flex-none truncate text-foreground" to={`/markets/${asset.id}`}>{asset.name[locale]}</Link>}</p>
  </li>
}

const groups = [{ id: 'all', label: '전체' }, { id: 'disclosure', label: '공시' }, { id: 'flash', label: '속보' }] as const
/** On the left edge of the window from the tape down. Beside the chat on a narrower screen there is no room for it, so it lies under the board. */
const place = 'fixed top-(--board-top) bottom-0 left-0 z-10 w-(--board-side) border-r border-(--board-line) bg-(--board-panel) max-[1380px]:in-data-chat:static max-[1380px]:in-data-chat:mt-3 max-[1380px]:in-data-chat:h-[300px] max-[1380px]:in-data-chat:w-auto max-[1380px]:in-data-chat:overflow-hidden max-[1380px]:in-data-chat:rounded-card max-[1380px]:in-data-chat:border'
/** Newest first. Lines that arrive later wait behind a button, so the lines being read never move. */
export function MarketNews({ items, children }: { items: readonly NewsItem[]; children?: ReactNode }) {
  const [group, setGroup] = useState<typeof groups[number]['id']>('all')
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set())
  if (!known.size && items.length) setKnown(new Set(items.map(item => item.id)))
  const waiting = known.size ? items.filter(item => !known.has(item.id)).length : 0
  const shown = items.filter(item => known.has(item.id) && (group === 'all' || (group === 'flash') === isNewsFlash(item))).sort(latestFirst)
  return <aside className={place} aria-labelledby="market-news-title"><div className="flex h-full flex-col overflow-hidden max-[1380px]:in-data-chat:flex-row">
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-11 flex-none items-center justify-between border-b border-(--board-line) pr-1.5 pl-3"><h2 className="text-[15px] leading-5 font-[650] tracking-[-.01em]" id="market-news-title">뉴스</h2>
        <div className="flex" role="group" aria-label="글 종류">{groups.map(({ id, label }) => <button key={id} type="button" className="min-h-8 rounded-[7px] px-2 text-[13px] text-muted hover:bg-(--board-hover) aria-pressed:font-[650] aria-pressed:text-foreground" aria-pressed={group === id} onClick={() => { setGroup(id); list?.scrollTo({ top: 0 }) }}>{label}</button>)}</div>
      </header>
      {/* It lies over the list, so nothing being read moves. */}
      {waiting > 0 && <button type="button" className="absolute top-[52px] left-1/2 z-3 min-h-8 -translate-x-1/2 rounded-full bg-(--orne-brand-navy) px-3.5 text-[13px] font-semibold text-(--orne-paper) shadow-[0_3px_10px_color-mix(in_srgb,var(--orne-ink)_18%,transparent)] dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy)" onClick={() => { setKnown(new Set(items.map(item => item.id))); setGroup('all'); list?.scrollTo({ top: 0 }) }}>새 글 {waiting}개</button>}
      {shown.length ? <ul className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--board-line)_transparent] overflow-x-hidden overflow-y-auto overscroll-contain" ref={setList} tabIndex={0} aria-label="뉴스 목록">{shown.map(item => <NewsLine key={item.id} item={item} />)}</ul> : <p className="flex-1 px-3 py-4 text-[14px] text-muted" role="status">아직 없어요</p>}
      {/* The terms of this source ask for the link wherever its lines are shown. */}
      {items.some(item => item.source === 'gdelt') && <a className="flex-none border-t border-(--board-line) px-3 py-1 text-[13px] leading-5 text-muted" href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">GDELT Project</a>}
    </div>
    {children}
  </div></aside>
}
