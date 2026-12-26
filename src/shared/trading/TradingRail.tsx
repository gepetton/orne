import { useEffect, useRef, type ReactNode } from 'react'
import './trading-terminal.css'

/** Whether a list under the pointer, up to the column itself, has more to show that way. */
function scrollsOn(from: EventTarget | null, column: HTMLElement, down: boolean) {
  for (let part = from instanceof Element ? from : null; part && column.contains(part); part = part.parentElement) {
    const room = down ? part.scrollHeight - part.clientHeight - part.scrollTop : part.scrollTop
    if (room >= 1 && part.scrollHeight > part.clientHeight && /auto|scroll/.test(getComputedStyle(part).overflowY)) return true
  }
  return false
}

/**
 * The left column of a trading page. Beside the chart it is fixed at the edge of the window under the header, as the chat is on the right:
 * neither the page nor its bounce moves it, and the wheel over it moves its lists alone.
 */
export function TradingRail({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  const column = useRef<HTMLElement>(null)
  useEffect(() => {
    const aside = column.current
    if (!aside) return
    // `overscroll-behavior` does nothing for a part without anything to scroll, such as the account card.
    const keep = (event: WheelEvent) => {
      if (event.cancelable && !event.ctrlKey && event.deltaY !== 0 && getComputedStyle(aside).position === 'fixed' && !scrollsOn(event.target, aside, event.deltaY > 0)) event.preventDefault()
    }
    aside.addEventListener('wheel', keep, { passive: false })
    return () => aside.removeEventListener('wheel', keep)
  }, [])
  return <div className="terminal-rail min-w-0 self-stretch lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:[contain:size]">
    <aside ref={column} aria-label={label} className={`min-w-0 lg:fixed lg:top-(--ob-header) lg:bottom-0 lg:left-0 lg:z-10 lg:w-[calc(var(--trade-left)+28px)] lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain lg:bg-(--ob-background) lg:pr-1 lg:pl-3 lg:[container:rail/size] lg:[scrollbar-width:thin] min-[96.0625rem]:w-(--trade-left) ${className}`}>{children}</aside>
  </div>
}
