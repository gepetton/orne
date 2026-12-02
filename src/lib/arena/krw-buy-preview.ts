import { exitEstimateMatches } from './attached-exit'
import Decimal from 'decimal.js'
import { memberApi } from '../account/api'
import { fxError, readFxQuote, type AutoFxEstimate } from './fx'
import { tradingPath, type FundingPreview, type PendingOrder } from './trading'

export const expiredFxQuote = (expiresAt: string, now = Date.now()) => !(Date.parse(expiresAt) > now)

type FundingDecision = { autoFx?: { quoteId: string; maxDebitAmount: string }; issue?: string }

export function fundingConsent(currency: string, shortfall: string, fx?: AutoFxEstimate | null): FundingDecision {
  const missing = new Decimal(shortfall)
  if (!missing.isFinite() || missing.isNegative()) return { issue: '주문 필요 금액을 확인할 수 없어요.' }
  if (missing.isZero()) return {}
  if (currency === 'KRW') return { issue: '주문에 사용할 원화 잔액이 부족해요.' }
  if (!fx?.quoteId || fx.fromCurrency !== 'KRW' || fx.toCurrency !== currency) return { issue: '원화 환율 견적을 확인할 수 없어요.' }
  if (expiredFxQuote(fx.expiresAt)) return { issue: '환율 견적이 만료됐어요.' }
  const debit = new Decimal(fx.requiredDebitAmount), fee = new Decimal(fx.feeAmount)
  if (!debit.isFinite() || !debit.gt(0) || !fee.isFinite() || !fee.gte(0) || fee.gt(debit)
    || !new Decimal(fx.creditedAmount).gte(missing)) return { issue: '원화 출금액을 확인할 수 없어요.' }
  if (fx.sourceSufficient !== true || !new Decimal(fx.sourceAvailable).gte(debit)) return { issue: '자동환전에 사용할 원화 잔액이 부족해요.' }
  return { autoFx: { quoteId: fx.quoteId, maxDebitAmount: fx.requiredDebitAmount } }
}

export async function readKrwBuyPreview(id: string, order: PendingOrder, currency: string) {
  const pending = structuredClone(order)
  delete pending.body.autoFx
  const resource = pending.kind === 'limit' ? 'spot-limit-orders' : 'spot-orders'
  const path = `${tradingPath(id)}/${resource}/funding-preview`
  const readPreview = (fxQuoteId?: string) => memberApi<FundingPreview>(path, {
    method: 'POST', body: fxQuoteId ? { ...pending.body, fxQuoteId } : pending.body,
  })
  let preview: FundingPreview | null = null
  try {
    preview = await readPreview()
    // Historical non-USD market orders use a separately selected quote.
    if (pending.kind === 'market' && currency !== 'KRW' && currency !== 'USD' && preview.currency === currency && new Decimal(preview.shortfall).gt(0)) {
      const quote = await readFxQuote(id, 'KRW', currency)
      if (expiredFxQuote(quote.expiresAt)) return { pending, preview, issue: '환율 견적이 만료됐어요.' }
      if (!quote.id || quote.fromCurrency !== 'KRW' || quote.toCurrency !== currency) return { pending, preview, issue: '원화 환율 견적을 확인할 수 없어요.' }
      preview = await readPreview(quote.id)
      if (new Decimal(preview.shortfall).gt(0) && (preview.fx?.quoteId !== quote.id || preview.fx.mode !== quote.mode
        || Date.parse(preview.fx.expiresAt) !== Date.parse(quote.expiresAt))) return { pending, preview, issue: '원화 환율 견적을 확인할 수 없어요.' }
    }
    if (preview.currency !== currency || preview.productRuleId !== pending.body.productRuleId) return { pending, preview: null, issue: '주문 상품과 통화를 확인할 수 없어요.' }
    if (pending.body.attachedExit && !exitEstimateMatches(pending.body.attachedExit, preview.attachedExit)) return { pending, preview: null, issue: '주문 조건을 확인할 수 없어요.' }
    const { autoFx, issue } = fundingConsent(currency, preview.shortfall, preview.fx)
    if (autoFx) pending.body.autoFx = autoFx
    return { pending, preview, issue }
  } catch (error) {
    const issue = fxError(error)
    if (issue) return { pending, preview, issue }
    throw error
  }
}
