import Decimal from 'decimal.js'
import type { LiveQuote } from '../market/api'

const Money = Decimal.clone({ precision: 80 })
const none: Decimal | null = null
/** A dollar and a won quote this close in time are one price; further apart the last rate converts. */
const pairSkewMs = 2000

/** The price orders fill at (not the display price of a domestic stock) and, for a dollar price, how many won a dollar of it is. */
export type LivePrice = { price: Decimal | null; rate: Decimal | null }
/** `seed`: the server's exchange rate, used only until the first won quote. */
export type Followed = { id: string; currency: string; inWon?: boolean; seed?: string | null }
type Quote = Pick<LiveQuote, 'value' | 'currency' | 'asOf' | 'pricing' | 'lastValue'>
type QuoteSource = { get: (id: string) => Quote; subscribe: (id: string, listener: () => void) => () => void }

const empty: LivePrice = { price: null, rate: null }

/**
 * Last price of every holding, shared by practice and Arena. A late or missing quote keeps the last
 * price, so amounts stay instead of falling back to a server value. Readers subscribe per holding,
 * so a quote redraws only its own amounts.
 */
export class LivePrices {
  private last = new Map<string, LivePrice>()
  private paired = new Set<string>()
  private methods = new Map<string, string | null>()
  private readers = new Map<string | null, Set<() => void>>()
  version = 0

  get(id: string): LivePrice { return this.last.get(id) ?? empty }

  /** `null` hears every holding, for totals. */
  subscribe(id: string | null, listener: () => void) {
    const group = this.readers.get(id) ?? new Set()
    this.readers.set(id, group)
    group.add(listener)
    return () => { group.delete(listener) }
  }

  follow(items: readonly Followed[], source: (id: string) => QuoteSource) {
    const stops = items.flatMap(item => {
      const store = source(item.id), read = () => this.read(item, store)
      return [store.subscribe(item.id, read), ...(item.inWon ? [store.subscribe(`${item.id}|KRW`, read)] : [])]
    })
    items.forEach(item => this.read(item, source(item.id)))
    return () => stops.forEach(stop => stop())
  }

  private read({ id, currency, inWon, seed }: Followed, store: QuoteSource) {
    const before = this.get(id), quote = store.get(id)
    const current = quote.value != null && quote.currency === currency ? new Money(quote.value) : null
    // A price converted another way is not this row's last price.
    const method = quote.pricing === undefined ? undefined : quote.pricing?.method ?? null, known = this.methods.get(id)
    const price = current ?? (method === undefined || known === undefined || method === known ? before.price : null)
    if (current && method !== undefined) this.methods.set(id, method)
    let rate = before.rate ?? (inWon && seed != null ? new Money(seed) : none)
    const won = inWon ? store.get(`${id}|KRW`) : undefined
    // The last won value of a row without a rate belongs to an earlier dollar price: the rate stays the last one, or the server's.
    if (won?.value != null && !won.lastValue && won.currency === 'KRW' && current?.gt(0)
      && (!this.paired.has(id) || Math.abs(Date.parse(won.asOf ?? '') - Date.parse(quote.asOf ?? '')) <= pairSkewMs)) {
      rate = new Money(won.value).div(current)
      this.paired.add(id)
    }
    const same = (a: Decimal | null, b: Decimal | null) => a === b || (!!a && !!b && a.eq(b))
    if (same(price, before.price) && same(rate, before.rate)) return
    this.last.set(id, { price, rate })
    this.version++
    for (const key of [id, null]) this.readers.get(key)?.forEach(listener => listener())
  }
}
