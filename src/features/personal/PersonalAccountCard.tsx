import type { ReactNode } from 'react'
import type { ValuationSummary } from '../../lib/personal/api'
import { CompactAmount } from '../../shared/trading/HoldingAmount'

/** Top of the phone home. Values come from the account summary as-is; a missing value shows a dash, never a zero. */
export function PersonalAccountCard({ summary, children }: { summary?: ValuationSummary; children?: ReactNode }) {
  return <section className="mobile-account-card" aria-labelledby="personal-account-title">
    <h2 id="personal-account-title">내 계좌</h2>
    {summary === undefined && children
      ? <p className="mobile-account-value mobile-account-blank" aria-hidden="true">— 원</p>
      : <>
        <p className="mobile-account-value"><span className="sr-only">총 평가금액 </span><CompactAmount value={summary?.netProceedsKrw} unit="KRW" showRawValue={false} /></p>
        <p className="mobile-account-change">평가손익 <CompactAmount value={summary?.unrealizedNetKrw} unit="KRW" profit />
          {summary?.netReturnPercent != null && <> (<CompactAmount value={summary.netReturnPercent} unit="%" />)</>}</p>
        {summary?.status === 'partial' && <p className="mobile-account-note">일부 종목은 시세를 확인하지 못해 빠져 있어요.</p>}
        {summary?.availableBuyAmountKrw !== undefined && <dl className="mobile-account-facts">
          <div><dt>주문 가능 금액</dt><dd><CompactAmount value={summary.availableBuyAmountKrw} unit="KRW" /></dd></div>
        </dl>}
      </>}
    {children}
  </section>
}
