import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react'

/** Where the pages begin: the row that starts each one, and how far down the list it is (one more for the end). */
type Layout = { ids: string[]; starts: number[]; tops: number[] }
const nothing: Layout = { ids: [], starts: [], tops: [0] }
export type OrderPages = {
  size?: number; layout: Layout; setLayout: (layout: Layout) => void
  /** Around a failed read under the rows. The pages stay as they were and scroll while it is there. */
  noticeBox: RefObject<HTMLDivElement | null>
  /** From zero. */
  page: number; count: number; hasMore: boolean; go: (page: number) => void; next: () => void
}

/**
 * Divides the orders that were read into pages: `size` rows each, or as many as the list has room for.
 * The first order of the page in view is remembered, so new orders and another window size keep it in view.
 */
export function useOrderPages({ feed, hasMore, more, size }: { feed: string; hasMore: boolean; more: () => void; size?: number }): OrderPages {
  const [view, setView] = useState<{ feed: string; layout: Layout; anchor: { id?: string; page: number } | null }>({ feed, layout: nothing, anchor: null })
  const { layout, anchor } = view.feed === feed ? view : { layout: nothing, anchor: null }
  if (view.feed !== feed) setView({ feed, layout, anchor })
  const setLayout = useCallback((next: Layout) => setView(current => current.feed !== feed || JSON.stringify(current.layout) === JSON.stringify(next) ? current : { ...current, layout: next }), [feed])
  const noticeBox = useRef<HTMLDivElement>(null)
  const { ids, starts } = layout
  const row = anchor?.id === undefined ? -1 : ids.indexOf(anchor.id)
  const page = !anchor || !starts.length ? 0 : row < 0 ? Math.min(anchor.page, starts.length - 1) : starts.filter(start => start <= row).length - 1
  // While there is more to read the last page may still fill up, so it gets its number only once it is opened.
  const unfinished = hasMore && starts.length > 1 && !(size && ids.length % size === 0)
  const count = starts.length && Math.max(starts.length - (unfinished ? 1 : 0), page + 1)
  const go = (to: number) => {
    const start = starts[to]
    setView(current => ({ ...current, anchor: to <= 0 ? null : { id: start === undefined ? undefined : ids[start], page: to } }))
  }
  return { size, layout, setLayout, noticeBox, page, count, hasMore, go, next: () => { go(page + 1); if (page + 1 >= count && hasMore) more() } }
}

/** The rows of one page. Beside the chart all of them stay laid out, those of other pages unseen, so their real heights decide what fits. */
export function OrderRows({ pages, children }: { pages?: OrderPages; children: ReactElement[] }) {
  const view = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null)
  const measure = useRef(() => {})
  const size = pages?.size, setLayout = pages?.setLayout, noticeBox = pages?.noticeBox
  const from = pages?.layout.starts[pages.page] ?? 0, to = pages?.layout.starts[pages.page + 1] ?? children.length
  useLayoutEffect(() => {
    measure.current = () => {
      if (!setLayout) return
      const ids = children.map(child => String(child.key))
      if (size) { setLayout({ ids, starts: ids.flatMap((_, index) => index % size ? [] : [index]), tops: [0] }); return }
      if (!view.current || !list.current) { setLayout(nothing); return }
      const heights = Array.from(list.current.children, row => row.getBoundingClientRect().height)
      const room = view.current.clientHeight + (noticeBox?.current?.offsetHeight ?? 0) + .5
      const starts = [0], tops = [0]
      let end = 0
      heights.forEach((height, index) => {
        if (index > (starts.at(-1) ?? 0) && end + height - (tops.at(-1) ?? 0) > room) { starts.push(index); tops.push(end) }
        end += height
      })
      setLayout({ ids, starts, tops: [...tops, end] })
    }
    measure.current()
    if (list.current && !size) Array.from(list.current.children, (row, index) => { if (row instanceof HTMLElement) row.style.visibility = index < from || index >= to ? 'hidden' : '' })
  })
  const measured = !!pages && !size && children.length > 0
  useEffect(() => {
    if (!measured || !view.current || !list.current) return
    const observer = new ResizeObserver(() => measure.current())
    observer.observe(view.current); observer.observe(list.current)
    return () => observer.disconnect()
  }, [measured])
  if (!children.length) return null
  if (!measured) return <ul className="activity-records">{size ? children.slice(from, to) : children}</ul>
  const { tops } = pages.layout, top = tops[pages.page] ?? 0
  // The bar, for a window lower than one row, stands outside the width of the form.
  return <div ref={view} className="side-scroll relative mr-[calc(-1*var(--side-gutter,0px))] min-h-0 flex-1 overflow-y-auto overscroll-contain">
    <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height: (tops[pages.page + 1] ?? top) - top }}>
      <ul ref={list} className="activity-records" style={{ marginTop: -top }}>{children}</ul>
    </div>
  </div>
}

const shownNumbers = 5
type PagerState = Pick<OrderPages, 'page' | 'count' | 'hasMore' | 'go' | 'next'>
const onlyPage: PagerState = { page: 0, count: 1, hasMore: false, go: () => {}, next: () => {} }
/**
 * `이전 1 2 3 다음`: five numbers at most, which follow the page in view. The dots say that older orders are still to be read.
 * With `always` it stays for a single page, for no orders and during a read, so the list over it keeps its height.
 */
export function OrderPager({ pages = onlyPage, disabled = false, always = false }: { pages?: PagerState; disabled?: boolean; always?: boolean }) {
  const { page, hasMore, go, next } = pages, count = always ? Math.max(1, pages.count) : pages.count
  if (!always && count < 2 && !hasMore) return null
  const first = Math.max(0, Math.min(page - 2, count - shownNumbers))
  return <nav className="activity-order-pages flex items-center justify-center gap-1 text-[12px]" aria-label="주문 내역 페이지">
    <button type="button" disabled={page === 0} onClick={() => go(page - 1)}>이전</button>
    {Array.from({ length: Math.min(shownNumbers, count) }, (_, index) => first + index).map(number =>
      <button key={number} type="button" className={`w-7 px-0 tabular-nums ${number === page ? 'font-bold' : 'text-(--terminal-muted)'}`} aria-current={number === page ? 'page' : undefined} onClick={() => go(number)}>{number + 1}<span className="sr-only"> 페이지</span></button>)}
    {/* Its room stays, so the buttons beside it do not move once everything is read. */}
    {(hasMore || count >= shownNumbers) && <span className="w-3 text-center text-(--terminal-muted)" aria-hidden="true">{hasMore && '…'}</span>}
    <button type="button" disabled={disabled || page + 1 >= count && !hasMore} onClick={next}>다음</button>
  </nav>
}
