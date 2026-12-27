import { test, expect } from '@playwright/test'
import Decimal from 'decimal.js'
import { createServer, type ViteDevServer } from 'vite'
import type { AccountValuation } from '../src/lib/arena/live-equity'
import type { LivePrice } from '../src/lib/trading/live-prices'

// Vite reads the modules (JSON, `import.meta.env`) in Node: no browser and no port.
let vite: ViteDevServer
let accountEquity: typeof import('../src/lib/arena/live-equity').accountEquity
let arenaHolding: typeof import('../src/lib/arena/live-equity').arenaHolding
let followedArena: typeof import('../src/lib/arena/live-equity').followedArena
test.beforeAll(async () => {
  vite = await createServer({ configFile: false, envFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ accountEquity, arenaHolding, followedArena } = await vite.ssrLoadModule('/src/lib/arena/live-equity.ts') as typeof import('../src/lib/arena/live-equity'))
})
test.afterAll(() => vite.close())

const tsla = { instrumentId: 'binance:TSLAUSDT', currency: 'USD' }
const leg = { ruleId: 'r', marketId: 'binance-tsla', currency: 'USD', quantity: '2', exitPrice: '100', netProceeds: '200', kind: 'spot' }
/** ₩1,000 and $10 of cash and two shares of $100, as the server adds them up at `rate`. */
function snapshot(rate: string | null, exits = [leg]): AccountValuation {
  const dollars = exits.reduce((sum, item) => sum.plus(item.netProceeds), new Decimal(10))
  return { competitionId: 'c', competitionStatus: 'running', reportingCurrency: 'KRW', evaluatedAt: '2026-12-27T00:00:00Z', valuation: {
    status: 'available', reason: null, equityKrw: rate ? dollars.mul(rate).plus(1000).toFixed() : '7', exits,
    currencies: [{ currency: 'KRW', fxRate: '1', cashBeforeExits: '1000' }, { currency: 'USD', fxRate: rate ?? '', cashBeforeExits: '10' }] } }
}
/** The market's won quote converts at another rate, about 1.2% away. */
const live = (price: string | null) => (): LivePrice => ({ price: price === null ? null : new Decimal(price), rate: new Decimal('1400') })

for (const rate of ['1349.5', '1333.27']) test(`at the server's prices the total is the server's own, at ${rate} won`, () => {
  for (const price of ['100', null]) for (const exits of [[leg], []]) {
    const account = snapshot(rate, exits)
    expect(accountEquity(account, live(price))).toBe(account.valuation.equityKrw)
  }
})

test('a live dollar price moves the total and its row by the same won', () => {
  const account = snapshot('1349.5')
  expect(arenaHolding(account, 'r', '2', 'USD', live('110')())?.krw?.toFixed()).toBe('296890')
  expect(accountEquity(account, live('110'))).toBe('311385')
})

test('without a server rate its own total stands and the row has no won', () => {
  const account = snapshot(null)
  expect(accountEquity(account, live('110'))).toBe('7')
  expect(arenaHolding(account, 'r', '2', 'USD', live('110')())).toMatchObject({ krw: null })
})

test('dollars follow neither won quotes nor an instrument that is not held', () => {
  expect(followedArena(snapshot('1349.5'), [tsla])).toEqual([{ id: tsla.instrumentId, currency: 'USD' }])
  expect(followedArena(snapshot('1349.5', []), [])).toEqual([])
})
