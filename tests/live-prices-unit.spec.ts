import { test, expect } from '@playwright/test'
import { LivePrices, type LivePrice } from '../src/lib/trading/live-prices'

type Quote = { value: string | null; currency: string; asOf: string | null }
function market() {
  const quotes = new Map<string, Quote>(), listeners = new Map<string, Set<() => void>>()
  return {
    source: () => ({
      get: (id: string) => quotes.get(id) ?? { value: null, currency: '', asOf: null },
      subscribe: (id: string, listener: () => void) => { const group = listeners.get(id) ?? new Set(); listeners.set(id, group); group.add(listener); return () => { group.delete(listener) } },
    }),
    publish(rows: Record<string, [string | null, number]>) {
      for (const [id, [value, second]] of Object.entries(rows)) quotes.set(id, { value, currency: id.endsWith('|KRW') ? 'KRW' : 'USD', asOf: new Date(second * 1000).toISOString() })
      new Set(Object.keys(rows).flatMap(id => [...listeners.get(id) ?? []])).forEach(listener => listener())
    },
  }
}
const read = ({ price, rate }: LivePrice) => [price?.toFixed(), price && rate ? price.mul(rate).toDecimalPlaces(6).toFixed() : null]

test('won follows the dollar price at once, and its own quote when both are of one moment', () => {
  const m = market(), prices = new LivePrices()
  prices.follow([{ id: 'a', currency: 'USD', inWon: true, seed: '1300' }], m.source)
  m.publish({ a: ['100', 1] }); expect(read(prices.get('a'))).toEqual(['100', '130000'])
  m.publish({ 'a|KRW': ['140000', 1] }); expect(read(prices.get('a'))).toEqual(['100', '140000'])
  // Only the dollar price is new and the won quote is old: the last rate converts, without a jump back.
  m.publish({ a: ['110', 10] }); expect(read(prices.get('a'))).toEqual(['110', '154000'])
  m.publish({ a: ['110', 11], 'a|KRW': ['155100', 11] }); expect(read(prices.get('a'))).toEqual(['110', '155100'])
})

test('a missing, late or other-currency quote keeps the last price, and a reopened list too', () => {
  const m = market(), prices = new LivePrices(), items = [{ id: 'a', currency: 'USD' }]
  const stop = prices.follow(items, m.source)
  m.publish({ a: ['100', 1] }); m.publish({ a: [null, 2] })
  expect(read(prices.get('a'))[0]).toBe('100')
  stop(); prices.follow(items, market().source)
  expect(read(prices.get('a'))[0]).toBe('100')
  const other = new LivePrices(), n = market()
  other.follow([{ id: 'a', currency: 'KRW' }], n.source); n.publish({ a: ['100', 1] })
  expect(other.get('a').price).toBeNull()
})

test('only the holding that moved is told, and an unchanged price tells nobody', () => {
  const m = market(), prices = new LivePrices(), told: string[] = []
  prices.follow([{ id: 'a', currency: 'USD' }, { id: 'b', currency: 'USD' }], m.source)
  prices.subscribe('a', () => told.push('a')); prices.subscribe('b', () => told.push('b')); prices.subscribe(null, () => told.push('total'))
  m.publish({ a: ['100', 1] }); m.publish({ a: ['100.0', 2] })
  expect(told).toEqual(['a', 'total'])
})
