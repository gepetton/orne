import Decimal from 'decimal.js'

const Exact = Decimal.clone({ precision: 120 })
const wholePart = (value: string) => value.replace(/\..*/, '').replace(/^0+/, '')

/** Orders count whole units, whatever finer step a product still has. Anything but digits, typed or pasted, changes nothing. */
export function typedQuantity(current: string, next: string) {
  if (/^\d{0,30}$/.test(next)) return next.replace(/^0+(?=\d)/, '')
  return current.includes('.') ? wholePart(current) : current
}
/** Only the whole of a holding that has a fraction may be sold as it is; once it no longer is that, the units remain. */
export function orderQuantity(draft: string, holding?: string | null) {
  return draft.includes('.') && !(holding && new Exact(holding).eq(draft)) ? wholePart(draft) : draft
}
