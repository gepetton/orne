import { orderStep } from '../../lib/account/order-price-filters'
import { currencyLabel, executionFeeLabel } from '../../lib/currency'
import { readArena, type Page, type Product } from '../../lib/arena/api'
import { arenaSpotMetalSize, arenaSpotUnit, isArenaOpeningProduct } from '../../lib/arena/product-universe'
import { instrumentName, personalAsset } from '../../lib/personal/api'
import { boardGroupOf, boardInstruments, type BoardGroup } from '../market/board-groups'

/** Every product of the contest: they stand on one screen, so all pages are read at once. */
export async function readProducts(path: string, privateRead: boolean, signal: AbortSignal) {
  const items: Product[] = []
  const seen = new Set<string>()
  for (let after: string | null = null; ;) {
    const page: Page<Product> = await readArena(`${path}?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`, privateRead, signal)
    items.push(...page.items)
    after = page.nextCursor
    if (!after) return items.filter(isArenaOpeningProduct)
    if (seen.has(after)) throw new Error('INVALID_PRODUCT_CURSOR')
    seen.add(after)
  }
}
/** What most of the products share, which is said once; only the others say their own. */
function mostCommon(values: string[]) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].reduce<[string, number] | undefined>((top, entry) => top && top[1] >= entry[1] ? top : entry, undefined)?.[0]
}
const quantityStep = (product: Product) => `${orderStep(product)}${arenaSpotUnit(product)}`
const feeOf = (product: Product) => executionFeeLabel(product.executionFeeRate)
/** The one fee of the contest; undefined until the products are read. */
export function feeSummary(items: Product[] | undefined) {
  const fees = new Set(items?.map(feeOf))
  return fees.size > 1 ? '종목마다 다름' : [...fees][0]
}

const names: { id: BoardGroup | undefined; name: string }[] = [
  { id: 'domestic', name: '국내' }, { id: 'overseas', name: '미국' }, { id: 'etf', name: 'ETF' }, { id: 'commodities', name: '원자재' }, { id: undefined, name: '기타' },
]
const settlement = (currency: string) => `${({ KRW: '원화', USD: '달러' } as Record<string, string>)[currency] ?? currencyLabel(currency)} 결제`
export function productGroups(items: Product[]) {
  const step = mostCommon(items.map(quantityStep)), fee = mostCommon(items.map(feeOf))
  const place = (item: Product) => { const at = boardInstruments.indexOf(item.instrumentId); return at < 0 ? boardInstruments.length : at }
  const sorted = [...items].sort((a, b) => place(a) - place(b))
  const groups = names.flatMap(({ id, name }) => {
    const own = sorted.filter(item => boardGroupOf(item.instrumentId) === id), first = own[0]
    if (!first) return []
    const settled = own.every(item => item.currency === first.currency) ? settlement(first.currency) : undefined
    const metal = own.find(item => arenaSpotUnit(item) === '온스')
    return [{ name, settled, ounce: metal && `1온스 = ${arenaSpotMetalSize(metal)}`, products: own.map(item => {
      const known = instrumentName(item.instrumentId)
      return { id: item.id, title: known === item.instrumentId ? item.code : known, icon: personalAsset(item)?.icon ?? 'market-index',
        own: [quantityStep(item) !== step && quantityStep(item), feeOf(item) !== fee && `수수료 ${feeOf(item)}`, !settled && settlement(item.currency)].filter(Boolean).join(', ') }
    }) }]
  })
  const sameFee = items.every(item => feeOf(item) === fee)
  return { step, fee, sameFee, same: sameFee && items.every(item => quantityStep(item) === step), groups }
}
