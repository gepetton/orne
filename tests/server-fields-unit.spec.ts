import { test, expect } from '@playwright/test'
import { averagePrice, spotCosts, type Fill } from '../src/lib/arena/spot-costs'
import { recentSplit, splitHoldingNote, type SplitAdjustment } from '../src/lib/trading/split'
import { haltedPriceNote, isHalted } from '../src/lib/trading/halt'

test('a halted holding shows its pre-halt price time in Korea time, and only with pre_halt', () => {
  expect(haltedPriceNote('2026-12-24T06:30:00Z')).toBe('정지 직전 가격이에요 (12월 24일 15:30 기준)')
  expect(haltedPriceNote(null)).toBe('정지 직전 가격이에요.')
  expect(isHalted({ valuationBasis: 'pre_halt' })).toBe(true)
  expect(isHalted({})).toBe(false)
  expect(isHalted(undefined)).toBe(false)
})

const split = (over: Partial<SplitAdjustment> = {}): SplitAdjustment => ({ id: 's1', kind: 'adjustment', marketId: 'm', unit: 'share', currency: 'USDT', productRuleId: 'r',
  oldShares: 20, newShares: 1, beforeQuantity: '45', afterQuantity: '2', remainderQuantity: '5', remainderAmount: '50', remainderExecutionId: 'e2', adjustedAt: '2026-12-24T01:00:00Z', ...over })
const fill = (sequence: number, side: string, quantity: string, cashAmount: string, executedAt: string): Fill => ({ id: `e${sequence}`, sequence, side, quantity, cashAmount, executedAt, productRuleId: 'r', currency: 'USDT' })

test('a holding says how its share count changed, without claiming an unchanged cost after a remainder sale', () => {
  expect(splitHoldingNote(split({ remainderQuantity: '0' }))).toBe('주식 20주가 1주로 합쳐졌어요. 수량과 평균 단가가 바뀌었고 투자 원금은 그대로예요.')
  expect(splitHoldingNote(split({ oldShares: 1, newShares: 5, remainderQuantity: '0' }))).toContain('주식 1주가 5주로 나뉘었어요.')
  expect(splitHoldingNote(split())).toBe('주식 20주가 1주로 합쳐졌어요. 수량과 평균 단가가 바뀌었고 남은 5주는 정지 직전 가격으로 팔았어요.')
  expect(splitHoldingNote(split({ kind: 'reversal' }))).toBe('잘못 바뀐 수량을 되돌렸어요.')
  const now = Date.parse('2026-12-25T00:00:00Z')
  expect(recentSplit([split()], () => true, now)?.id).toBe('s1')
  expect(recentSplit([split()], () => true, now + 40 * 86_400_000)).toBeUndefined()
  expect(recentSplit([split({ afterQuantity: '0' })], () => true, now)).toBeUndefined()
})

test('Arena cost survives a split, its remainder sale, a later purchase and a reversal', () => {
  const fills = [fill(1, 'buy', '45', '450', '2026-12-23T00:00:00Z'), fill(2, 'sell', '5', '50', '2026-12-24T01:00:00Z')]
  const held = (list: Fill[], items: SplitAdjustment[]) => { const cost = spotCosts(list, items).get('r/USDT'); return cost && [cost.quantity.toFixed(), cost.amount.toFixed()] }
  expect(held(fills, [split()])).toEqual(['2', '400'])
  expect(held([...fills, fill(3, 'buy', '1', '210', '2026-12-24T02:00:00Z')], [split()])).toEqual(['3', '610'])
  const undone = split({ id: 's2', kind: 'reversal', oldShares: 1, newShares: 20, beforeQuantity: '2', afterQuantity: '40', remainderQuantity: '0', remainderAmount: null, remainderExecutionId: null, adjustedAt: '2026-12-24T01:30:00Z' })
  expect(held(fills, [undone, split()])).toEqual(['40', '400'])
  // No rows: as before. Rows that do not match the fills never give a wrong cost.
  expect(held(fills, [])).toEqual(['40', '400'])
  expect(() => spotCosts([fills[0]], [split()])).toThrow()
})

test('Arena average price leaves the buy fee out, like practice, and is blank without the gross amounts', () => {
  const rows = [{ ...fill(1, 'buy', '2', '201', '2026-12-23T00:00:00Z'), grossAmount: '200' }, { ...fill(2, 'buy', '1', '111', '2026-12-23T01:00:00Z'), grossAmount: '110' },
    { ...fill(3, 'sell', '1', '150', '2026-12-23T02:00:00Z'), grossAmount: '151' }]
  const average = (list: Fill[], items: SplitAdjustment[] = []) => { const cost = spotCosts(list, items).get('r/USDT'); return cost && averagePrice(cost) }
  expect(average(rows)).toBe('103.333333333333333333')
  expect(average(rows, [split({ oldShares: 1, newShares: 10, beforeQuantity: '2', afterQuantity: '20', remainderQuantity: '0', remainderExecutionId: null })])).toBe('10.333333333333333333')
  expect(average([rows[0], fill(2, 'buy', '1', '111', '2026-12-23T01:00:00Z')])).toBeNull()
})
