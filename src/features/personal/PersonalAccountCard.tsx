import type { ReactNode } from 'react'
import type { Valuation, ValuationSummary } from '../../lib/personal/api'
import { partialTotalNote, practiceTotals } from '../../lib/personal/live-holdings'
import { useLivePrices } from '../../lib/trading/use-live-prices'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { haltedTotalNote } from '../../lib/trading/halt'

/** Top of the phone home. The total follows the holdings below it; everything else is the account summary as-is. a missing value shows a dash, never a zero. */
export function PersonalAccountCard({ summary, valuations, complete = false, children }: { summary?: ValuationSummary; valuations?: Valuation[]; complete?: boolean; children?: ReactNode }) {
  const shown = practiceTotals(valuations ?? [], complete, useLivePrices()), totals = shown ?? summary
  return <section className="mobile-account-card" aria-labelledby="personal-account-title">
    <h2 id="personal-account-title">내 계좌</h2>
    {summary === undefined && children
      ? <p className="mobile-account-value mobile-account-blank" aria-hidden="true">— 원</p>
      : <>
        <p className="mobile-account-value"><span className="sr-only">총 평가금액 </span><CompactAmount value={totals?.netProceedsKrw} unit="KRW" showRawValue={false} /></p>
        <p className="mobile-account-change">평가손익 <CompactAmount value={totals?.unrealizedNetKrw} unit="KRW" profit showRawValue={false} />
          {totals?.netReturnPercent != null && <> (<CompactAmount value={totals.netReturnPercent} unit="%" showRawValue={false} />)</>}</p>
        {summary?.haltedQuoteAt && <p className="mobile-account-note">{haltedTotalNote}</p>}
        {!shown && summary?.status === 'partial' && <p className="mobile-account-note">{partialTotalNote}</p>}
        {summary?.availableBuyAmountKrw !== undefined && <dl className="mobile-account-facts">
          <div><dt>주문 가능 금액</dt><dd><CompactAmount value={summary.availableBuyAmountKrw} unit="KRW" /></dd></div>
        </dl>}
      </>}
    {children}
  </section>
}
