import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isNewsFlash, type NewsItem, type OlderNews } from './market-news'
import { NewsLine, OpenFiling } from './NewsLine'
import { useOpenFiling } from './use-open-filing'

const latestFirst = (a: NewsItem, b: NewsItem) => b.publishedOn.localeCompare(a.publishedOn) || Date.parse(b.publishedAt ?? b.seenAt) - Date.parse(a.publishedAt ?? a.seenAt)

const groups = [{ id: 'all', label: '전체' }, { id: 'disclosure', label: '공시' }, { id: 'flash', label: '속보' }] as const
/** On the left edge of the window from the tape down. Beside the chat on a narrower screen there is no room for it, so it lies under the board. */
const place = 'fixed top-(--board-top) bottom-0 left-0 z-10 w-(--board-side) border-r border-(--board-line) bg-(--board-panel) max-[1380px]:in-data-chat:static max-[1380px]:in-data-chat:mt-3 max-[1380px]:in-data-chat:h-[300px] max-[1380px]:in-data-chat:w-auto max-[1380px]:in-data-chat:overflow-hidden max-[1380px]:in-data-chat:rounded-card max-[1380px]:in-data-chat:border'
// A tab with fewer lines than this reads on by itself, this many pages at most.
const enoughLines = 10, mostPages = 3
const nearEnd = 200
/** Newest first. Lines that arrive later wait behind a button, so the lines being read never move. Reaching the end reads the page before. */
export function MarketNews({ items, older, fold, children }: { items: readonly NewsItem[]; older?: OlderNews; fold?: ReactNode; children?: ReactNode }) {
  const [group, setGroup] = useState<typeof groups[number]['id']>('all')
  const [list, setList] = useState<HTMLUListElement | null>(null)
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set())
  const filing = useOpenFiling()
  if (!known.size && items.length) setKnown(new Set(items.map(item => item.id)))
  const seen = (item: NewsItem) => known.has(item.id) || older?.ids.has(item.id) === true
  const waiting = known.size ? items.filter(item => !seen(item)).length : 0
  const shown = items.filter(item => seen(item) && (group === 'all' || (group === 'flash') === isNewsFlash(item))).sort(latestFirst)
  const pages = useRef<Partial<Record<typeof group, number>>>({})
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
  return <aside className={place} aria-labelledby="market-news-title"><div className="flex h-full flex-col overflow-hidden max-[1380px]:in-data-chat:flex-row">
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-11 flex-none items-center justify-between border-b border-(--board-line) pr-1.5 pl-3"><h2 className="text-[15px] leading-5 font-[650] tracking-[-.01em]" id="market-news-title">뉴스</h2>
        <div className="ml-auto flex" role="group" aria-label="글 종류">{groups.map(({ id, label }) => <button key={id} type="button" className="min-h-8 rounded-[7px] px-2 text-[13px] text-muted hover:bg-(--board-hover) aria-pressed:font-[650] aria-pressed:text-foreground" aria-pressed={group === id} onClick={() => { setGroup(id); list?.scrollTo({ top: 0 }) }}>{label}</button>)}</div>{fold}
      </header>
      {/* It lies over the list, so nothing being read moves. */}
      {waiting > 0 && <button type="button" className="absolute top-[52px] left-1/2 z-3 min-h-8 -translate-x-1/2 rounded-full bg-(--orne-brand-navy) px-3.5 text-[13px] font-semibold text-(--orne-paper) shadow-[0_3px_10px_color-mix(in_srgb,var(--orne-ink)_18%,transparent)] dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy)" onClick={() => { setKnown(new Set(items.map(item => item.id))); setGroup('all'); list?.scrollTo({ top: 0 }) }}>새 글 {waiting}개</button>}
      {shown.length ? <ul className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--board-line)_transparent] overflow-x-hidden overflow-y-auto overscroll-contain" ref={setList} onScroll={event => { void readOn(event.currentTarget) }} tabIndex={0} aria-label="뉴스 목록">{shown.map(item => <NewsLine key={item.id} item={item} filing={filing.search(item.id)} />)}</ul> : <p className="flex-1 px-3 py-4 text-[14px] text-muted" role="status">아직 없어요</p>}
      {/* The terms of this source ask for the link wherever its lines are shown. */}
      {items.some(item => item.source === 'gdelt') && <a className="flex-none border-t border-(--board-line) px-3 py-1 text-[12px] leading-[18px] text-muted" href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">GDELT Project</a>}
    </div>
    {children}
  </div>
    <OpenFiling filing={filing} items={items} />
  </aside>
}
