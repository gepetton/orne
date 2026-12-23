import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { OrderSide } from './use-mobile-market'
import './mobile-order-flow.css'

export function MobileOrderDock({ onOrder, buyDisabled = false }: { onOrder: (side: OrderSide) => void; buyDisabled?: boolean }) {
  return <div className="mobile-order-dock grid grid-cols-2 gap-2" role="group" aria-label="주문하기">
    <button type="button" data-side="sell" onClick={() => onOrder('sell')}>매도</button>
    <button type="button" data-side="buy" disabled={buyDisabled} onClick={() => onOrder('buy')}>매수</button>
  </div>
}

/** Stays mounted while closed so an order in flight keeps its request and result. */
export function MobileOrderSheet({ open, title, onClose, children }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  useLayoutEffect(() => () => ref.current?.close(), [])
  return <dialog ref={ref} className="mobile-order-sheet" aria-label={typeof title === 'string' ? title : '주문'}
    onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientY < bounds.top) onClose()
    }}>
    <header className="flex items-center justify-between gap-3">
      <h2 className="min-w-0 truncate">{title}</h2>
      <button type="button" onClick={onClose} aria-label="닫기">×</button>
    </header>
    {children}
  </dialog>
}
