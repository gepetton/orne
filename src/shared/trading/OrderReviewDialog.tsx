import type { ReactNode } from 'react'
import { FeatureDialog } from '../ui/FeatureDialog'

const objectParticle = (unit: string) => ['주', '온스', '파운드'].includes(unit) ? '를' : unit === '계약' ? '을' : ''

/** The quantity of the question an order review asks: "1주를". */
export const reviewQuantity = (quantity: string, unit: string) => `${quantity}${unit}${objectParticle(unit)}`

/** The last look at an order before it is sent, for practice and Arena. `blocked`: it cannot be sent as it stands. */
export function OrderReviewDialog({ name, size, exactSize, side, market, limitPrice, exactLimitPrice, condition, values, busy, blocked = false, onClose, onSubmit, children }: {
  name: string; size: string; exactSize?: string; side: 'buy' | 'sell'; market: boolean
  limitPrice?: ReactNode; exactLimitPrice?: string; values?: ReactNode
  /** A reserved order: what has to happen before the limit order goes out. */
  condition?: ReactNode
  busy: boolean; blocked?: boolean; onClose: () => void; onSubmit: () => void; children?: ReactNode
}) {
  return <FeatureDialog title={<>{name} <span title={exactSize}>{size}</span> {market && '시장가로 '}{side === 'buy' ? '매수' : '매도'}{condition && ' 예약'}할까요?</>} variant="confirmation" className="personal-order-review" dismissible={!busy} onClose={onClose}>
    <div className="personal-order-review-body">
      {limitPrice && <p className="personal-order-review-summary wrap-anywhere">{condition && <>{condition} </>}지정가 <strong title={exactLimitPrice}>{limitPrice}</strong></p>}
      {values && <OrderReviewValues>{values}</OrderReviewValues>}
      {children}
    </div>
    <footer className="personal-order-review-actions flex flex-wrap justify-end gap-2 p-[18px_24px_24px]">
      <button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={onClose}>취소하기</button>
      <button type="button" className="terminal-submit" data-side={side} disabled={busy || blocked} onClick={onSubmit}>
        {busy ? '주문 확인 중' : condition ? '예약' : '주문'}
      </button>
    </footer>
  </FeatureDialog>
}

export function OrderReviewValues({ children }: { children: ReactNode }) {
  return <dl className="personal-order-review-values pt-2 [font-variant-numeric:tabular-nums] [border-top:1px_solid_var(--ob-border)]">{children}</dl>
}

export function OrderReviewValue({ label, exact, children }: { label: string; exact?: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd title={exact}>{children}</dd></div>
}
