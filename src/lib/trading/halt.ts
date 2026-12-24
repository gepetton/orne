/**
 * A halted instrument is valued at its last bid before the halt. These fields appear only while a
 * halt applies; without them every screen stays as it was. Wording is shared by practice and Arena.
 */
export type HaltEvidence = { valuationBasis?: string | null; haltedAt?: string | null; sourceAt?: string | null; price?: string | null }
export const isHalted = (evidence?: HaltEvidence | null) => evidence?.valuationBasis === 'pre_halt'

export const haltedBadge = '거래 정지'
export const haltedTotalNote = '거래가 정지된 종목은 정지 직전 가격으로 계산했어요.'
export const haltedRankNote = '거래가 정지된 종목은 정지 직전 가격으로 계산한 순위예요.'
export const haltedSettlementNote = '거래가 정지된 종목이 있어 최종 가격을 확인하고 있어요. 확인이 끝나면 순위가 확정돼요.'

/** "정지 직전 가격이에요 (12월 24일 15:30 기준)" in Korea time; the time is the price's own. */
export function haltedPriceNote(at?: string | null) {
  const time = at ? new Date(at) : null
  if (!time || Number.isNaN(time.getTime())) return '정지 직전 가격이에요.'
  const parts = Object.fromEntries(new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(time).map(part => [part.type, part.value]))
  return `정지 직전 가격이에요 (${parts.month}월 ${parts.day}일 ${parts.hour}:${parts.minute} 기준)`
}
