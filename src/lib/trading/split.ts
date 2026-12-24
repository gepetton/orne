import Decimal from 'decimal.js'

/** What a share split or merge did to one holding (`…/split-adjustments`, newest first). Shared by practice and Arena. */
export type SplitAdjustment = {
  id: string; kind: string; marketId: string; unit: string; currency: string
  productRuleId?: string; instrumentId?: string
  oldShares: number; newShares: number; beforeQuantity: string; afterQuantity: string
  /** Old shares that did not fill a new order step; they were sold at the last price before the halt. */
  remainderQuantity: string; remainderAmount: string | null; remainderExecutionId?: string | null
  realizedNet?: string | null; adjustedAt: string
}

export const splitCancelledNote = '주식 수가 바뀌어 주문이 취소됐어요. 새 가격으로 다시 걸어 주세요.'
export const splitRemainderNote = '주식 수가 바뀌고 남은 수량을 정지 직전 가격으로 팔았어요.'
export const splitReasonNote = (reason?: string | null) =>
  reason === 'SPLIT_ADJUSTED' ? splitCancelledNote : reason === 'SPLIT_REMAINDER' ? splitRemainderNote : null

export const soldRemainder = (item: SplitAdjustment) => Number(item.remainderQuantity) > 0

/** The line under a holding. Selling a remainder lowers the invested amount, so that case does not say it is unchanged. */
export function splitHoldingNote(item: SplitAdjustment) {
  if (item.kind === 'reversal') return '잘못 바뀐 수량을 되돌렸어요.'
  if (item.kind !== 'adjustment') return null
  const change = `주식 ${item.oldShares}주가 ${item.newShares}주로 ${item.newShares < item.oldShares ? '합쳐졌어요' : '나뉘었어요'}.`
  return soldRemainder(item)
    ? `${change} 수량과 평균 단가가 바뀌었고 남은 ${new Decimal(item.remainderQuantity).toFixed()}주는 정지 직전 가격으로 팔았어요.`
    : `${change} 수량과 평균 단가가 바뀌었고 투자 원금은 그대로예요.`
}

const noteDays = 30
/** The latest change of one holding while it is still news. A holding that ended with the split has no line. */
export function recentSplit(items: readonly SplitAdjustment[], same: (item: SplitAdjustment) => boolean, now = Date.now()) {
  const latest = items.find(same)
  return latest && Number(latest.afterQuantity) > 0 && now - Date.parse(latest.adjustedAt) < noteDays * 86_400_000 ? latest : undefined
}
