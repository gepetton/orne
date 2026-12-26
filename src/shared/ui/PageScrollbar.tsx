import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import './page-scrollbar.css'

/**
 * Stands in for the browser's own bar of the page, which it hides, so the bar can lie beside what scrolls.
 * The page still scrolls with the window. `className` says where: `<PageScrollbar label="…" controls="main-content" className="top-(--ob-header) right-(--rail-right) bottom-0 z-10" />`.
 */
export function PageScrollbar({ label, controls, className }: { label: string; controls: string; className: string }) {
  const [metrics, setMetrics] = useState({ height: 0, top: 0, travel: 0, max: 0, value: 0 })
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; y: number; scroll: number } | null>(null)

  useEffect(() => {
    const element = track.current
    if (!element) return
    let frame = 0
    const measure = () => {
      frame = 0
      const viewport = window.innerHeight
      const total = document.documentElement.scrollHeight
      const length = element.clientHeight
      const height = Math.min(length, Math.max(36, length * viewport / total))
      const max = Math.max(0, total - viewport)
      const value = Math.max(0, Math.min(max, window.scrollY))
      const travel = length - height
      setMetrics({ height, top: max ? value / max * travel : 0, travel, max, value })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    const observer = new ResizeObserver(schedule)
    observer.observe(document.body)
    observer.observe(element)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    measure()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  const scrollTo = (top: number) => window.scrollTo({ top, behavior: 'instant' })
  const page = () => (track.current?.clientHeight ?? window.innerHeight) * .9
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, y: event.clientY, scroll: window.scrollY }
  }
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start || start.pointerId !== event.pointerId || !metrics.travel) return
    scrollTo(start.scroll + (event.clientY - start.y) / metrics.travel * metrics.max)
  }
  const endDrag = () => { drag.current = null }
  // Beside the thumb: one page towards the pointer.
  const pressTrack = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const thumb = event.currentTarget.getBoundingClientRect().top + metrics.top
    scrollTo(window.scrollY + (event.clientY < thumb ? -page() : page()))
  }
  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const positions: Record<string, number> = {
      ArrowDown: window.scrollY + 40, ArrowUp: window.scrollY - 40,
      PageDown: window.scrollY + page(), PageUp: window.scrollY - page(),
      Home: 0, End: metrics.max,
    }
    const top = positions[event.key]
    if (top === undefined) return
    event.preventDefault()
    scrollTo(top)
  }

  // The track stays when there is nothing to scroll: while it is there the browser's own bar cannot come and go.
  return <div ref={track} data-page-scrollbar="" className={`fixed hidden w-3 [@media(hover:hover)_and_(pointer:fine)]:block ${metrics.max ? '' : 'pointer-events-none'} ${className}`} onPointerDown={pressTrack}>
    {metrics.max > 0 && <div className="group/thumb absolute inset-x-0 top-0 cursor-grab touch-none rounded-[6px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--orne-border-22) active:cursor-grabbing" role="scrollbar" tabIndex={0}
      aria-label={label} aria-controls={controls} aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={Math.round(metrics.max)} aria-valuenow={Math.round(metrics.value)}
      style={{ height: metrics.height, transform: `translateY(${metrics.top}px)` }}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} onKeyDown={handleKey}>
      <span className="absolute inset-y-0 right-1 w-[5px] rounded-full bg-(--orne-surface-27)/45 group-hover/thumb:bg-(--orne-surface-27)/95 group-focus-visible/thumb:bg-(--orne-surface-27)/95 group-active/thumb:bg-(--orne-surface-27)/95" />
    </div>}
  </div>
}
