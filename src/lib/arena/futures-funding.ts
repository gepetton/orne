import { exitEstimateMatches } from './attached-exit'
import Decimal from 'decimal.js'
import { memberApi, MemberApiError } from '../account/api'
import { fundingConsent } from './krw-buy-preview'
import type { FuturesCommand, FuturesPreview, FuturesLimitPreview } from './futures'
import { fxError, type AutoFxEstimate } from './fx'
import { tradingError, tradingPath } from './trading'

export type EntryCommand = Exclude<FuturesCommand, { kind: 'exit' }>
export type FuturesFundingReview = {
  command: EntryCommand
  preview?: FuturesPreview
  limitPreview?: FuturesLimitPreview
  estimate?: AutoFxEstimate
  issue?: string
}

export function futuresFundingError(error: unknown) {
  if (error instanceof MemberApiError && error.code === 'INSUFFICIENT_AVAILABLE_CASH') return '주문을 예약할 수 있는 잔액이 부족해요.'
  return fxError(error) ?? tradingError(error)
}

export async function readFuturesFunding(id: string, order: EntryCommand, currency: string): Promise<FuturesFundingReview> {
  // The preview must never contain consent from an earlier quote.
  const command = structuredClone(order)
  delete command.body.autoFx
  const review: FuturesFundingReview = { command }
  if (command.kind === 'limit' && command.body.reduceOnly) return review

  const request = { method: 'POST', body: command.body }
  let shortfall: string, eligible: string, fx: AutoFxEstimate | null
  if (command.kind === 'market') {
    const p = await memberApi<FuturesPreview>(`${tradingPath(id)}/leverage-orders/funding-preview`, request)
    if (p.currency !== currency || p.productRuleId !== command.body.productRuleId) return { command, issue: '선물 상품의 주문 견적을 확인할 수 없어요.' }
    review.preview = p
    shortfall = p.cashShortfall
    eligible = new Decimal(p.openedQuantity).gt(0) ? p.additionalCashRequired : '0'
    fx = p.fx
  } else {
    const p = await memberApi<FuturesLimitPreview>(`${tradingPath(id)}/leverage-limit-orders/funding-preview`, request)
    if (p.currency !== currency || p.productRuleId !== command.body.productRuleId) return { command, issue: '선물 상품의 주문 견적을 확인할 수 없어요.' }
    review.limitPreview = p
    shortfall = p.shortfall
    eligible = p.openingReserve
    fx = p.fx
  }
  if (command.body.attachedExit && !exitEstimateMatches(command.body.attachedExit, review.preview?.attachedExit ?? review.limitPreview?.attachedExit)) return { ...review, issue: '주문 조건을 확인할 수 없어요.' }
  if (new Decimal(shortfall).gt(eligible)) return { ...review, issue: '신규 진입에 사용할 수 있는 금액이 부족해요.' }
  const { issue, autoFx } = fundingConsent(currency, shortfall, fx)
  if (autoFx && fx) {
    command.body.autoFx = autoFx
    review.estimate = fx
  }
  review.issue = issue
  return review
}
