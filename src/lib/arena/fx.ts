import { memberApi, MemberApiError } from '../account/api'
import { tradingPath } from './trading'
/** `usd_krw_publication`: contests from February 2027 convert at the hourly USD/KRW, without a fee. */
const fxModes = ['synthetic_replay', 'market_reference', 'usd_krw_publication'] as const
type FxMode = typeof fxModes[number]
type FxQuote = { id: string; mode: FxMode; fromCurrency: string; toCurrency: string; rate: string; feeRate: string; sourceAt: string; expiresAt: string }
type FxPreview = Omit<FxQuote, 'id'> & { quoteId: string; sourceAmount: string; feeAmount: string; debitedAmount: string; creditedAmount: string; feeMode: string }
export type Conversion = FxPreview & { id: string; executedAt: string; endSettlement: boolean; roundingMode: string }
type FxCommand = { clientKey: string; quoteId: string; sourceAmount: string; mode: FxMode }
type PendingFx = { body: FxCommand; preview: FxPreview }
export type AutoFxEstimate = { mode: FxMode | 'market_cross_reference'; quoteId: string; fromCurrency: string; toCurrency: string; rate: string; feeRate: string; sourceAvailable: string; requiredDebitAmount: string; feeAmount: string; creditedAmount: string; sourceAt: string; expiresAt: string; sourceSufficient: boolean }
export const readFxQuote = (id: string, fromCurrency: string, toCurrency: string) => memberApi<FxQuote>(`${tradingPath(id)}/fx-quotes?${new URLSearchParams({ fromCurrency, toCurrency })}`)
export const fxError = (error: unknown) => {
  if (error instanceof MemberApiError) {
    const messages: Record<string, string> = { AUTO_FX_QUOTE_UNAVAILABLE: '현재 사용할 수 있는 환율 견적이 없어요.', AUTO_FX_CURRENCY_MISMATCH: '주문 통화와 환율 견적을 다시 확인해 주세요.', MARKET_FX_EVIDENCE_UNAVAILABLE: '원천 호가가 만료되었거나 사용 중지됐어요. 다시 확인해 주세요.', FX_MODE_MISMATCH: '환율 견적 유형이 변경됐어요. 다시 확인해 주세요.', CURRENT_FX_QUOTE_UNAVAILABLE: '현재 사용할 수 있는 환율 견적이 없어요.', FX_QUOTE_EXPIRED: '환율 견적이 만료됐어요. 금액을 다시 확인해 주세요.', FX_QUOTE_NOT_FOUND: '환율 견적을 찾을 수 없어요.', INVALID_FX_REQUEST: '환전 금액과 통화별 소수 자릿수를 확인해 주세요.', AUTO_FX_DEBIT_LIMIT_EXCEEDED: '필요한 환전액이 동의한 한도를 넘었어요. 다시 확인해 주세요.', FX_ORDER_CONVERSION_ONLY: '달러 환전은 주문할 때만 할 수 있어요.', INSUFFICIENT_AVAILABLE_BALANCE: '환전할 수 있는 잔액이 부족해요.' }
    return messages[error.code]
  }
  return undefined
}
export const fxPendingKey = (member: string, id: string) => `orne:arena:fx-pending:${member}:${id}`
export function readPendingFx(member: string, id: string): PendingFx | null {
  const raw = sessionStorage.getItem(fxPendingKey(member, id)); if (!raw) return null
  const value = JSON.parse(raw) as PendingFx
  if (!value?.body || !fxModes.includes(value.body.mode) || typeof value.body.clientKey !== 'string' || typeof value.body.quoteId !== 'string' || typeof value.body.sourceAmount !== 'string' || !value.preview || value.preview.quoteId !== value.body.quoteId || value.preview.mode !== value.body.mode) throw new Error('INVALID_PENDING_FX')
  return value
}
