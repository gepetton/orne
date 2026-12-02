import Decimal from 'decimal.js'
import { formatTradeMoney, formatTradeUnitPrice } from './trading-format'

/** Display names only. Stablecoin amounts are never relabelled as fiat money. */
export function currencyLabel(currency?: string | null) {
  return currency === 'KRW' ? '원' : currency === 'USD' ? '$' : currency ?? ''
}

/** Attach the display unit after formatting a decimal, preserving its sign. */
export function withCurrency(number: string, currency: string) {
  if (currency === 'USD') return number.startsWith('-') ? `-$${number.slice(1)}` : `$${number}`
  if (currency === 'KRW') return `${number}원`
  return currency ? `${number} ${currency}` : number
}

export function moneyLabel(value: string, currency: string, available = false) {
  return withCurrency(formatTradeMoney(value, currency, available), currency)
}

export function unitPriceLabel(value: string, currency: string, tick?: string | null, instrumentId?: string) {
  return withCurrency(formatTradeUnitPrice(value, currency, tick, instrumentId), currency)
}

export function executionFeeLabel(rate: string | null | undefined) {
  if (rate == null || rate === '') return '—'
  const percent = new Decimal(rate).mul(100)
  return percent.isZero() ? '없음' : `${percent.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed()}%`
}
