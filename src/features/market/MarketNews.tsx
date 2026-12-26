import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isNewsFlash, useDisclosures, type NewsItem, type OlderNews } from './market-news'
import { NewsLine } from './NewsLine'
import { useOpenFiling } from './use-open-filing'

const latestFirst = (a: NewsItem, b: NewsItem) => b.publishedOn.localeCompare(a.publishedOn) || Date.parse(b.publishedAt ?? b.seenAt) - Date.parse(a.publishedAt ?? a.seenAt)

const groups = [{ id: 'all', label: '전체' }, { id: 'news', label: '뉴스' }, { id: 'disclosure', label: '공시' }] as const
type Group = typeof groups[number]['id']
/** On the left edge of the window. */
const place = 'fixed top-(--board-top) bottom-0 left-0 z-10 w-(--board-side) border-r border-(--board-line) bg-(--board-panel)'
/** Beside the chat on a narrower screen there is no room for it, so it lies under the board; elsewhere it is out of sight there. */
const under = 'max-[1380px]:in-data-chat:static max-[1380px]:in-data-chat:mt-3 max-[1380px]:in-data-chat:h-[300px] max-[1380px]:in-data-chat:w-auto max-[1380px]:in-data-chat:overflow-hidden max-[1380px]:in-data-chat:rounded-card max-[1380px]:in-data-chat:border'
// A tab with fewer lines than this reads on by itself, this many pages at most.
const enoughLines = 10, mostPages = 3
const nearEnd = 200
/** Newest first. Lines that arrive later wait behind a button, so the lines being read never move. Reaching the end reads the page before. `partial`: the lines asked for are not all here yet. */
function Lines({ group, items, older, partial = false, onAll }: { group: Group; items: readonly NewsItem[]; older?: OlderNews; partial?: boolean; onAll?: () => void }) {
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set())
  const filing = useOpenFiling()
  if (!known.size && items.length) setKnown(new Set(items.map(item => item.id)))
  const seen = (item: NewsItem) => known.has(item.id) || older?.ids.has(item.id) === true
  const waiting = known.size ? items.filter(item => !seen(item)).length : 0
  const shown = items.filter(item => seen(item) && (group !== 'news' || isNewsFlash(item))).sort(latestFirst)
  const pages = useRef<Partial<Record<Group, number>>>({})
  const short = group !== 'all' && shown.length < enoughLines && older?.more === true
  useEffect(() => {
    const read = pages.current[group] ?? 0
    if (!older || !short || read >= mostPages) return
    pages.current[group] = read + 1
    void older.load().then(brought => { if (!brought) pages.current[group] = (pages.current[group] ?? 1) - 1 })
  }, [older, short, group])
  async function readOn(box: HTMLUListElement) {
    if (!older?.more || box.scrollHeight - box.scrollTop - box.clientHeight > nearEnd) return
    const lines = box.childElementCount
    // A page can hold nothing for the open tab.
    for (let page = 0; page < mostPages && box.childElementCount === lines && await older.load(); page++) await new Promise(requestAnimationFrame)
  }
  const [below, setBelow] = useState(false)
  useEffect(() => {
    if (!list) return
    const look = () => setBelow(list.scrollHeight - list.scrollTop - list.clientHeight > 1)
    const size = new ResizeObserver(look)
    size.observe(list)
    list.addEventListener('scroll', look, { passive: true })
    return () => { size.disconnect(); list.removeEventListener('scroll', look) }
  }, [list, shown.length])
  // The other tab of the same lines starts at its top.
  useEffect(() => { list?.scrollTo({ top: 0 }) }, [list, group])
  return <>
    {/* It lies over the list, so nothing being read moves. */}
    {waiting > 0 && <button type="button" className="absolute top-[52px] left-1/2 z-3 min-h-8 -translate-x-1/2 rounded-full bg-(--orne-brand-navy) px-3.5 text-[13px] font-semibold text-(--orne-paper) shadow-[0_3px_10px_color-mix(in_srgb,var(--orne-ink)_18%,transparent)] dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy)" onClick={() => { setKnown(new Set(items.map(item => item.id))); onAll?.(); list?.scrollTo({ top: 0 }) }}>새 글 {waiting}개</button>}
    {shown.length ? <div className="relative flex min-h-0 flex-1 flex-col"><ul className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--board-line)_transparent] overflow-x-hidden overflow-y-auto overscroll-contain px-1 py-1.5" ref={setList} onScroll={event => { void readOn(event.currentTarget) }} tabIndex={0} aria-label="뉴스 목록">{shown.map(item => <NewsLine key={item.id} item={item} filing={filing.search(item.id)} />)}</ul>
      {/* The lines fade out while more of them lie below. */}
      <i className={`pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-(--board-panel) to-transparent transition-opacity motion-reduce:transition-none ${below ? '' : 'opacity-0'}`} aria-hidden="true" />
    </div> : <p className="flex-1 px-3 py-4 text-[14px] text-muted" role="status">{!partial && '아직 없어요'}</p>}
    {/* An empty band, so that the column ends on a line of its own and not in the middle of an article. */}
    <div className="h-3.5 flex-none border-t border-(--board-line)" />
  </>
}
const isFiled = (item: NewsItem) => !isNewsFlash(item)
/** The column. What companies file is asked for by itself; until that answer comes, the ones among all the lines stand there. */
export function MarketNews({ items, older, fold, below = true }: { items: readonly NewsItem[]; older: OlderNews; fold?: ReactNode; below?: boolean }) {
  const [group, setGroup] = useState<Group>('all')
  const filed = useDisclosures(group === 'disclosure')
  return <aside className={`${place} ${below ? under : 'max-[1380px]:in-data-chat:invisible'}`} aria-labelledby="market-news-title"><div className="relative flex h-full flex-col overflow-hidden">
    <header className="flex h-11 flex-none items-center justify-between border-b border-(--board-line) pr-1.5 pl-3"><h2 className="text-[15px] leading-5 font-[650] tracking-[-.01em]" id="market-news-title">뉴스</h2>
      <div className="ml-auto flex" role="group" aria-label="글 종류">{groups.map(({ id, label }) => <button key={id} type="button" className="min-h-8 rounded-[7px] px-2 text-[13px] text-muted hover:bg-(--board-hover) aria-pressed:font-[650] aria-pressed:text-foreground" aria-pressed={group === id} onClick={() => setGroup(id)}>{label}</button>)}</div>{fold}
    </header>
    {group !== 'disclosure' ? <Lines key="all" group={group} items={items} older={older} onAll={() => setGroup('all')} />
      : filed.read ? <Lines key="filed" group={group} items={filed.items.filter(isFiled)} older={filed.older} />
        : <Lines key="partial" group={group} items={items.filter(isFiled)} partial />}
  </div></aside>
}
