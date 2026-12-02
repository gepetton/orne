import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

export function AboutScrollbar() {
  const [metrics, setMetrics] = useState({ height: 0, top: 0, travel: 0, max: 0, value: 0 })
  const drag = useRef<{ pointerId: number; y: number; scroll: number } | null>(null)

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const viewport = window.innerHeight
      const total = document.documentElement.scrollHeight
      const track = Math.max(0, viewport - 8)
      const height = Math.min(track, Math.max(36, track * viewport / total))
      const max = Math.max(0, total - viewport)
      const value = Math.max(0, Math.min(max, window.scrollY))
      const travel = track - height
      setMetrics({ height, top: max ? value / max * travel : 0, travel, max, value })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    const observer = new ResizeObserver(schedule)
    observer.observe(document.body)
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

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, y: event.clientY, scroll: window.scrollY }
  }
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start || start.pointerId !== event.pointerId || !metrics.travel) return
    window.scrollTo({ top: start.scroll + (event.clientY - start.y) / metrics.travel * metrics.max, behavior: 'instant' })
  }
  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const positions: Record<string, number> = {
      ArrowDown: window.scrollY + 40, ArrowUp: window.scrollY - 40,
      PageDown: window.scrollY + window.innerHeight * .9,
      PageUp: window.scrollY - window.innerHeight * .9,
      Home: 0, End: metrics.max,
    }
    const top = positions[event.key]
    if (top === undefined) return
    event.preventDefault()
    window.scrollTo({ top, behavior: 'instant' })
  }

  if (!metrics.max) return null
  return <div className="l2-scrollbar">
    <div className="l2-scrollbar-thumb" role="scrollbar" tabIndex={0}
      aria-label="소개 페이지 스크롤" aria-controls="l2-main" aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={Math.round(metrics.max)} aria-valuenow={Math.round(metrics.value)}
      style={{ height: metrics.height, transform: `translateY(${metrics.top}px)` }}
      onPointerDown={startDrag} onPointerMove={moveDrag}
      onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
      onLostPointerCapture={() => { drag.current = null }} onKeyDown={handleKey} />
  </div>
}
