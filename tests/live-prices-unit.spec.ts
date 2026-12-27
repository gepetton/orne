import { test, expect } from '@playwright/test'
import { createServer } from 'vite'
import { LivePrices, type LivePrice } from '../src/lib/trading/live-prices'

type Quote = { value: string | null; currency: string; asOf: string | null; lastValue?: true }
function market() {
  const quotes = new Map<string, Quote>(), listeners = new Map<string, Set<() => void>>()
  return {
    source: () => ({
      get: (id: string) => quotes.get(id) ?? { value: null, currency: '', asOf: null },
      subscribe: (id: string, listener: () => void) => { const group = listeners.get(id) ?? new Set(); listeners.set(id, group); group.add(listener); return () => { group.delete(listener) } },
    }),
    publish(rows: Record<string, [string | null, number, true?]>) {
      for (const [id, [value, second, lastValue]] of Object.entries(rows)) quotes.set(id, { value, currency: id.endsWith('|KRW') ? 'KRW' : 'USD', asOf: new Date(second * 1000).toISOString(), lastValue })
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

test('the last won value makes no rate: the server rate converts, and without one its own amount stands', async () => {
  const vite = await createServer({ configFile: false, envFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    const { valuedHolding } = await vite.ssrLoadModule('/src/lib/personal/live-holdings.ts') as typeof import('../src/lib/personal/live-holdings')
    const holding = { position: { currency: 'USD', quantity: '2', cost: '180', unallocatedBuyFee: '0' }, value: null, evidence: null, reporting: { netProceedsKrw: '271000' } } as unknown as Parameters<typeof valuedHolding>[0]
    const m = market(), seeded = new LivePrices(), bare = new LivePrices()
    seeded.follow([{ id: 'a', currency: 'USD', inWon: true, seed: '1300' }], m.source)
    bare.follow([{ id: 'a', currency: 'USD', inWon: true }], m.source)
    const won = () => [seeded, bare].map(prices => valuedHolding(holding, prices.get('a')).krw)
    m.publish({ a: ['100', 100], 'a|KRW': ['150000', 1, true] }); expect(won()).toEqual(['260000', '271000'])
    // The rate is back: both quotes are current and make it as before. It stays when only the last won value is left.
    m.publish({ a: ['100', 200], 'a|KRW': ['140000', 200] }); expect(won()).toEqual(['280000', '280000'])
    m.publish({ a: ['110', 300], 'a|KRW': ['140000', 200, true] }); expect(won()).toEqual(['308000', '308000'])
  } finally { await vite.close() }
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
