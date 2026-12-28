import Decimal from 'decimal.js'
import { formatTradeMoney, formatTradeUnitPrice } from './trading-format'

/** Display names only. Stablecoin amounts are never relabelled as fiat money. */
export function currencyLabel(currency?: string | null) {
  return currency === 'KRW' ? '원' : currency === 'USD' ? '$' : currency ?? ''
}

/** Attach the display unit after formatting a decimal, preserving its sign. */
function withCurrency(number: string, currency: string) {
  if (currency === 'USD') return number.startsWith('-') ? `-$${number.slice(1)}` : `$${number}`
  if (currency === 'KRW') return `${number}원`
  return currency ? `${number} ${currency}` : number
}

export function moneyLabel(value: string, currency: string, available = false) {
  return withCurrency(formatTradeMoney(value, currency, available), currency)
}

/** Round hundreds of millions of won read as 억, so 100,000,000 is 1억원. */
export function capitalLabel(value: string, currency: string) {
  const hundredMillions = new Decimal(value).div(100_000_000)
  return currency === 'KRW' && hundredMillions.gte(1) && hundredMillions.isInteger() ? `${hundredMillions.toFixed()}억원` : moneyLabel(value, currency)
}

export function unitPriceLabel(value: string, currency: string, tick?: string | null, instrumentId?: string) {
  return withCurrency(formatTradeUnitPrice(value, currency, tick, instrumentId), currency)
}

export function executionFeeLabel(rate: string | null | undefined) {
  if (rate == null || rate === '') return '—'
  const percent = new Decimal(rate).mul(100)
  return percent.isZero() ? '없음' : `${percent.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed()}%`
}
