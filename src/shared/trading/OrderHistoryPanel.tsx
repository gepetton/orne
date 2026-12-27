import type { ReactNode } from 'react'
import { OrderPager, type OrderPages } from './order-pages'
import '../ui/side-fold.css'
import './trading-activity.css'

/** The orders behind the last tab of the ticket. The page holds `open`, so it knows what to read; without it the ticket has no such tab. */
export type TicketHistory = { open: boolean; setOpen: (open: boolean) => void; panel: ReactNode }

/**
 * The orders of the instrument on the chart, in the width of the ticket. The numbers of `pages` stand at the end of the ticket,
 * or of the window where that is lower than the ticket (144px is what stands over the list and the padding under it).
 * They are always there. Without pages the list scrolls over a single number.
 */
export function OrderHistoryPanel({ children, pages, disabled }: { children: ReactNode; pages?: OrderPages; disabled?: boolean }) {
  return <section aria-label="내역" className="flex min-h-0 flex-1 flex-col max-lg:h-[480px] max-lg:flex-none lg:max-h-[calc(100dvh-var(--ob-header)-144px)]">
    {pages ? <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      : <div className="side-scroll mr-[calc(-1*var(--side-gutter,0px))] min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>}
    <div className="flex-none border-t border-(--terminal-line) pt-2 [&>nav]:mt-0"><OrderPager always pages={pages} disabled={disabled} /></div>
  </section>
}
