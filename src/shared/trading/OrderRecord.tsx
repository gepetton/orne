import Decimal from 'decimal.js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'
import { CompactAmount } from './HoldingAmount'
import { TradeDetailButton } from './TradeDetailButton'
import './trading-activity.css'

const Money = Decimal.clone({ precision: 120 })

export function RecordTime({ value }: { value: string }) {
  const date = new Date(value)
  return <time dateTime={value}>{date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })}<small>{date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })}</small></time>
}

export function ActivityEmpty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="activity-empty flex-col"><strong>{title}</strong>{children && <p>{children}</p>}</div>
}

/** A market order carries no amount of its own; the row asks for the filled one once it is on screen. */
function WhenSeen({ children }: { children: () => ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!anchor.current || seen) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true) })
    observer.observe(anchor.current)
    return () => observer.disconnect()
  }, [seen])
  return <span ref={anchor}>{seen && children()}</span>
}

type OrderRecordProps = {
  icon?: string; name: string; onOpenChart?: () => void
  side?: 'BUY' | 'SELL'
  /** What it was when it was neither bought nor sold, such as the valuation that ends a contest. */
  label?: string
  method?: '시장가' | '지정가' | '예약'
  createdAt: string; currency: string; unit: string; priceTick?: string | null; quantityStep?: string | null
  quantity: string; limitPrice?: string | null
  /** The most a buy by amount may spend; it is also the amount shown. */
  inputAmount?: string | null
  /** Reads and shows the filled amount of a market order. */
  filledAmount?: () => ReactNode
  filledQuantity?: string; remainingQuantity?: string; cancelledQuantity?: string
  status?: string | null
  notes?: ReactNode
  cancelling?: boolean; cancelDisabled?: boolean; onCancel?: () => void
  onDetail?: () => void; detail?: ReactNode
  /** In the width of the order ticket, whose list is of one instrument and does not name it. */
  ticket?: boolean
}

/** One order in the practice and Arena lists: what was ordered on the left, its price, size and state on the right. */
export function OrderRecord({ icon = 'market-index', name, onOpenChart, side, label, method, createdAt, currency, unit, priceTick, quantityStep, quantity, limitPrice, inputAmount, filledAmount, filledQuantity = '0', remainingQuantity = '0', cancelledQuantity = '0', status, notes, cancelling = false, cancelDisabled = false, onCancel, onDetail, detail, ticket = false }: OrderRecordProps) {
  const sideName = side && (side === 'BUY' ? '매수' : '매도')
  const filled = Number(filledQuantity) > 0
  const amount = inputAmount ?? (limitPrice != null ? new Money(limitPrice).mul(quantity).toFixed() : null)
  const step = quantityStep ?? null
  const partial = (filled && !new Money(filledQuantity).eq(quantity) || Number(cancelledQuantity) > 0) && <small>체결 <CompactAmount value={filledQuantity} quantityStep={step} unit="" /> 대기 <CompactAmount value={remainingQuantity} quantityStep={step} unit="" /> 취소 <CompactAmount value={cancelledQuantity} quantityStep={step} unit="" /></small>
  const limit = inputAmount && <small>금액 상한 <CompactAmount value={inputAmount} unit={currency} /></small>
  if (ticket) {
    // Here a waiting order has a button that says 취소, so one that was cancelled says it is done.
    return <li className="grid-cols-1! gap-1! py-2.5! text-[13px] leading-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="font-semibold">{sideName ? <span className="activity-side" data-side={side}>{sideName}</span> : label} <CompactAmount value={quantity} quantityStep={step} unit={unit} /></span>
        {limitPrice != null ? <span><span className="activity-order-price-label">주문가 </span><CompactAmount value={limitPrice} priceTick={priceTick ?? null} unit={currency} /></span>
          : filled && filledAmount && <span><span className="activity-order-price-label">체결 금액 </span><WhenSeen>{filledAmount}</WhenSeen></span>}
      </div>
      <div className="activity-record-value flex flex-wrap items-baseline justify-between gap-x-2 text-[12px]! text-(--terminal-muted) [&_small]:mt-0! [&_small]:text-[12px]!">
        <span>{method && <>{method} </>}<RecordTime value={createdAt} /></span>
        <span className="ml-auto flex items-baseline">{status && <span>{status === '취소' ? '취소됨' : status}</span>}
          {onCancel && <button className="activity-action ml-1.5 inline-flex h-[26px]! min-h-0! items-center rounded-md border! border-(--orne-border-11)! px-2! font-semibold text-(--ob-text)" type="button" aria-label="주문 취소" disabled={cancelling || cancelDisabled} onClick={onCancel}>{cancelling ? '취소 중' : '취소'}</button>}
          {detail}{filled && sideName && onDetail && <TradeDetailButton name={name} side={sideName} onClick={onDetail} />}</span>
      </div>
      <div className="empty:hidden [&_small]:mt-0!">{notes}{partial}{limit}</div>
    </li>
  }
  const heading = <><HomeAssetIcon symbol={icon} size={28} /><span><strong>{name}</strong><small>
    <span className="activity-order-direction">
      {amount != null && currency ? <><CompactAmount value={amount} unit={currency} />{' '}</> : filled && filledAmount && <WhenSeen>{filledAmount}</WhenSeen>}
      {sideName ? <span className="activity-side" data-side={side}>{sideName}</span> : label}
    </span>{' '}{method && <>{method}{' '}</>}<RecordTime value={createdAt} />
  </small></span></>
  return <li>
    {onOpenChart ? <button type="button" className="activity-asset cursor-pointer text-left" aria-label={`${name} 차트 보기`} onClick={onOpenChart}>{heading}</button>
      : <div className="activity-asset">{heading}</div>}
    <div className="activity-record-value text-right wrap-anywhere">
      <div>
        {limitPrice != null && <><span className="activity-order-price-label">주문가 </span><CompactAmount value={limitPrice} priceTick={priceTick ?? null} unit={currency} />{' '}</>}
        <CompactAmount value={quantity} quantityStep={step} unit={unit} />
      </div>
      {notes}
      {(status || onCancel) && <small>{status && <span>{status}</span>}{onCancel && <button className="activity-action" type="button" disabled={cancelling || cancelDisabled} onClick={onCancel}>{cancelling ? '취소 중' : '주문 취소'}</button>}</small>}
      {partial}
      {limit}
      {detail}
      {filled && sideName && onDetail && <TradeDetailButton name={name} side={sideName} onClick={onDetail} />}
    </div>
  </li>
}
