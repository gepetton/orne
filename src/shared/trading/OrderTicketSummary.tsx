import Decimal from 'decimal.js'
import type { ReactNode } from 'react'
import { executionFeeLabel, moneyLabel } from '../../lib/currency'

const Money = Decimal.clone({ precision: 120 })

/** Under the order input: the quantity step and what can still be bought or sold. `children`: a limit of one place only. */
export function OrderTicketFacts({ id, step, unit, side, available, exactAvailable, children }: {
  id: string; step?: string; unit: string; side: 'buy' | 'sell'; available?: string; exactAvailable?: string; children?: ReactNode
}) {
  return <dl id={id} className="terminal-ticket-facts">
    {step && <div><dt>수량 단위</dt><dd>{new Money(step).toFixed()}{unit}</dd></div>}
    {children}
    {available !== undefined && <div><dt>{side === 'sell' ? '매도 가능' : '주문 가능 금액'}</dt><dd title={exactAvailable}>{available}</dd></div>}
  </dl>
}

/** Above the order button: the smallest order, the fee and the amount at the limit price. */
export function OrderTicketEstimate({ minimumId, minNotional, currency, feeRate, amount, children }: {
  minimumId: string; minNotional?: string | null; currency?: string; feeRate?: string; amount: string | null; children?: ReactNode
}) {
  const hasFee = !!feeRate && new Money(feeRate).gt(0)
  const fee = amount && hasFee ? new Money(amount).mul(feeRate).toFixed() : null
  const money = (value: string | null) => value && currency ? moneyLabel(value, currency) : '체결 시 확정'
  return <dl className="terminal-estimate">
    {currency && minNotional != null && <div id={minimumId}><dt>최소 주문금액</dt><dd title={minNotional}>{moneyLabel(minNotional, currency)}{hasFee && ' · 수수료 별도'}</dd></div>}
    {hasFee && <>
      <div><dt>수수료율</dt><dd>{executionFeeLabel(feeRate)}</dd></div>
      <div><dt>예상 수수료</dt><dd title={fee ?? undefined}>{money(fee)}</dd></div>
    </>}
    {children}
    <div><dt>주문금액</dt><dd title={amount ?? undefined}>{money(amount)}</dd></div>
  </dl>
}
