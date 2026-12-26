import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'
import { haltedBadge, haltedPriceNote } from '../../lib/trading/halt'
import { splitHoldingNote, type SplitAdjustment } from '../../lib/trading/split'
import { AccountCardPlace } from './AccountCard'
import { amountText } from './amount-text'
import { BracketedPercent, CompactAmount } from './HoldingAmount'
import type { HoldingAmounts } from './HoldingValues'
import { ReadError, TradingPageControl } from './TradingPageControl'
import '../ui/side-fold.css'
import './trading-activity.css'

const rowHeight = 56, headHeight = 'h-[26px] flex-none'
// Three holdings and the name line of the fourth, which says there is more; one fewer where the column is low.
const listHeight = 'max-h-[200px] [@container_rail_(max-height:807px)]:max-h-[144px]'
type Page = Parameters<typeof TradingPageControl>[0]['data']
const muted = 'text-(--terminal-muted)'

/** What is held, between the account and the instruments. What is left unread comes with the button at the end. */
export function HoldingRail({ page, children }: { page?: Page; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null)
  // The averages stand in every row or in none. One without room has wrapped to a second line, out of sight, and then the others are not shown either.
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const averages = element.querySelectorAll<HTMLElement>('[data-average]')
    const fit = () => element.toggleAttribute('data-short', Array.from(averages).some(average => average.offsetLeft === average.parentElement?.offsetLeft))
    fit()
    const observer = new ResizeObserver(fit)
    for (const average of averages) { observer.observe(average); if (average.parentElement) observer.observe(average.parentElement) }
    return () => observer.disconnect()
  })
  return <section aria-label="보유 수익률" className="mb-2 flex min-h-0 flex-col [&_.activity-amount]:[font-weight:inherit]">
    {/* As the title of the instruments below. */}
    <h2 className={`${headHeight} px-2 text-[14px] leading-[19.5px] font-[650] tracking-normal text-(--ob-text)`}>보유 종목</h2>
    <ul ref={list} className={`group/held side-scroll min-h-14 overflow-y-auto overscroll-contain ${listHeight}`}>{children}{page && (page.next !== null || page.error) && <li><TradingPageControl data={page} /></li>}</ul>
  </section>
}

export type HoldingRailRowProps = {
  icon: string; name: string; amounts: HoldingAmounts; quantity: ReactNode; average?: string | null
  halted?: { at?: string | null }; split?: SplitAdjustment; selected: boolean; position: number; onChoose?: () => void
}
export function HoldingRailRow({ icon, name, amounts: { currency, priceTick = null, proceeds, pnl, percent }, quantity, average, halted, split, selected, position, onChoose }: HoldingRailRowProps) {
  const row = useRef<HTMLLIElement>(null), moved = useRef<number | null>(null)
  // The chosen holding comes into sight inside its own list; the page stays where it is.
  useLayoutEffect(() => {
    const list = row.current?.parentElement
    if (!selected || !row.current || !list) return
    const item = row.current
    const reveal = () => {
      // The list may have grown since: start over unless the reader has scrolled it.
      if (moved.current !== null && list.scrollTop === moved.current) list.scrollTop = 0
      const at = item.getBoundingClientRect(), within = list.getBoundingClientRect(), before = list.scrollTop
      if (at.top < within.top) list.scrollTop += at.top - within.top
      else if (at.bottom > within.bottom) list.scrollTop += at.bottom - within.bottom
      if (list.scrollTop !== before) moved.current = list.scrollTop
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    return () => observer.disconnect()
  }, [selected, position])
  const priceNote = halted && haltedPriceNote(halted.at), splitNote = split && splitHoldingNote(split)
  const note = [priceNote, splitNote].filter(Boolean).join(' ')
  const look = 'flex h-14 w-full items-center gap-2 rounded-md px-2 text-left [&_.home-asset-icon]:size-7 [&_.home-asset-icon]:flex-none'
  const content = <>
    <HomeAssetIcon symbol={icon} size={28} />
    <span className="min-w-0 flex-1 whitespace-nowrap">
      <span className="flex items-baseline justify-between gap-2 text-[14px] leading-5"><strong className="min-w-0 truncate font-semibold">{name}</strong>
        <span className="flex-none font-semibold"><CompactAmount value={proceeds} unit={currency} showRawValue={false} /></span></span>
      <span className="flex justify-between gap-2 text-[12px] leading-4">
        {/* The average wraps as a whole where there is no room for it: half a price would be a wrong one. */}
        <span className={`flex h-4 min-w-0 flex-1 flex-wrap overflow-hidden ${muted}`} title={average == null ? undefined : `평균 ${amountText({ value: average, unit: currency, priceTick }).text}`}><span>{quantity}</span>{average != null && <span className="whitespace-pre group-data-short/held:invisible" data-average>, 평균 <CompactAmount value={average} unit={currency} priceTick={priceTick} showRawValue={false} /></span>}</span>
        <span className="flex-none"><CompactAmount value={pnl} unit={currency} profit showRawValue={false} />{percent != null && <BracketedPercent value={percent} showRawValue={false} />}</span></span>
      {note && <small className={`block truncate text-[11px] leading-[14px] ${muted}`} title={note}>{halted && <>{haltedBadge}<span className="sr-only"> {priceNote}</span>{splitNote && ' '}</>}{splitNote}</small>}
    </span>
  </>
  return <li ref={row}>{onChoose
    ? <button type="button" aria-pressed={selected} onClick={onChoose} className={`${look} cursor-pointer not-aria-pressed:hover:bg-(--orne-surface-02) focus-visible:-outline-offset-2 aria-pressed:bg-(--orne-surface-08) dark:not-aria-pressed:hover:bg-(--orne-accent-94) dark:aria-pressed:bg-(--orne-border-31)`}>{content}</button>
    : <div className={look}>{content}</div>}</li>
}

/**
 * The holdings with the largest value first. They are put in order when the page opens and when what is held changes,
 * and once more as values come in, never because a price moved.
 */
export function useHeldOrder<T>(items: readonly T[], idOf: (item: T) => string, wonOf: (item: T) => string | null | undefined): T[] {
  const rows = items.map(item => ({ id: idOf(item), item, won: wonOf(item) }))
  const signature = JSON.stringify(rows.map(row => row.id).sort()), known = rows.filter(row => row.won != null).length
  const [kept, setKept] = useState({ signature: '', known: 0, order: [] as string[] })
  let order = kept.order
  if (signature !== kept.signature || known > kept.known) {
    order = rows.toSorted((a, b) => Number(b.won ?? -1) - Number(a.won ?? -1)).map(row => row.id)
    setKept({ signature, known, order })
  }
  return order.flatMap(id => rows.find(row => row.id === id)?.item ?? [])
}

/**
 * The place of the account and the holdings above the instruments. Until the holdings are read it is as high as they were last time on this device,
 * and `waiting` hides the instruments when that is not known, so the list is never pushed down.
 */
export function useHoldingRail(page: 'practice' | 'arena', { items, loading, error, retry }: Page & { items: readonly unknown[] }) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const key = `orne:held-${page}`, count = Math.min(items.length, 5)
  const [before] = useState(() => {
    try { const saved = localStorage.getItem(key); return saved === null ? null : Math.min(5, Number(saved) || 0) } catch { return null }
  })
  const [read, setRead] = useState(false)
  const settled = !loading || items.length > 0
  if (settled && !read) setRead(true)
  useEffect(() => {
    if (loading || error) return
    try { localStorage.setItem(key, String(count)) } catch { /* Only the first layout depends on it. */ }
  }, [key, count, loading, error])
  return { node, waiting: !read && before === null,
    place: <div className="flex min-h-0 flex-col">
      <div ref={setNode} className="contents">{!node && <AccountCardPlace arena={page === 'arena'} />}</div>
      {!read && !!before && <div className="mb-2 flex min-h-0 flex-col"><div className={headHeight} /><div className={`overflow-hidden ${listHeight}`}><div style={{ height: before * rowHeight }} /></div></div>}
      {error && !items.length && <ReadError message={error} disabled={loading} onRetry={retry} />}
    </div> }
}
