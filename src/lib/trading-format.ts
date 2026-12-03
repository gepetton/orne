import Decimal from 'decimal.js'
import { marketPriceDecimals } from './market/listed-metals'

function displayDecimal(value: string, places: number, rounding: Decimal.Rounding, trim = false) {
  const decimal = new Decimal(value)
  if (!decimal.isFinite()) return '—'
  const rounded = decimal.toDecimalPlaces(places, rounding)
  const fixed = (rounded.isZero() ? new Decimal(0) : rounded).toFixed(places)
  const [integer = fixed, fraction] = fixed.split('.')
  const digits = trim ? fraction?.replace(/0+$/, '') : fraction
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (digits ? '.' + digits : '')
}

function precisionFromStep(step: string | null | undefined, fallback: number) {
  if (!step) return fallback
  const increment = new Decimal(step)
  return increment.isFinite() && increment.gt(0) ? increment.decimalPlaces() : fallback
}

export function formatTradeMoney(value: string, currency: string, available = false) {
  if (currency !== 'KRW' && currency !== 'USD') {
    const decimal = new Decimal(value)
    return displayDecimal(value, decimal.decimalPlaces(), Decimal.ROUND_DOWN, true)
  }
  return displayDecimal(value, currency === 'KRW' ? 0 : 2, available ? Decimal.ROUND_FLOOR : Decimal.ROUND_HALF_UP)
}

export function formatTradeQuantity(value: string, step?: string | null) {
  return displayDecimal(value, Math.min(4, precisionFromStep(step, 4)), Decimal.ROUND_DOWN, true)
}

export function formatTradeUnitPrice(value: string, currency: string, tick?: string | null, instrumentId = '') {
  if (currency !== 'KRW' && currency !== 'USD') return formatTradeMoney(value, currency)
  const places = currency === 'KRW' ? 0 : Math.min(4, Math.max(2, precisionFromStep(tick, marketPriceDecimals(instrumentId, currency))))
  return displayDecimal(value, places, Decimal.ROUND_HALF_UP)
}

export function formatTradeRate(value: string, digits = 2) {
  return displayDecimal(value, digits, Decimal.ROUND_HALF_UP)
}

export function formatSignedTradeRate(value: string, digits = 2) {
  const text = formatTradeRate(value, digits)
  return !text.startsWith('-') && /[1-9]/.test(text) ? '+' + text : text
}
