import type { Page } from '@playwright/test'

const names = {
  SAMSUNG: '삼성전자', SKHYNIX: 'SK하이닉스', HYUNDAI: '현대차', NAVER: '네이버',
  LGELECTRONICS: 'LG전자', HANMI: '한미반도체', SAMSUNGEM: '삼성전기',
}
type StockKey = keyof typeof names

export type StockFixture = {
  value: string | null
  state?: 'available' | 'delayed'
  observedAt?: number
  expiresAt?: number
  comparison?: { baseline: string; absolute: string; percent: string; source: 'manual' | 'provider'; closesAt?: string }
}
const defaultStock: StockFixture = {
  value: '123.45',
  comparison: { baseline: '120', absolute: '3.45', percent: '2.88', source: 'provider' },
}

export function domesticStockView(now: number, overrides: Partial<Record<StockKey, StockFixture>> = {}) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const rows = (Object.keys(names) as StockKey[]).map(key => {
    const stock = overrides[key] ?? defaultStock
    const instrument = `data-instrument="binance:${key}USDT"`
    if (stock.value === null) return `<p ${instrument} data-state="unavailable">${names[key]} <strong>—</strong></p>`
    const state = stock.state ?? 'available'
    const close = stock.comparison?.closesAt ?? '2026-11-20T11:00:00+00:00'
    const basis = stock.comparison ? ` data-baseline-krw="${stock.comparison.baseline}" data-change="${stock.comparison.absolute}" data-percent="${stock.comparison.percent}" data-basis-fx-source="${stock.comparison.source}"` : ''
    const num = Number(stock.value).toLocaleString('en-US', { maximumFractionDigits: 0 })
    const diff = stock.comparison ? ` (${Number(stock.comparison.percent) < 0 ? '' : '+'}${Number(stock.comparison.percent).toFixed(2)}%)` : ''
    return `<p ${instrument} data-stock-observed-at="${iso(stock.observedAt ?? now - 200)}" data-expires-at="${iso(stock.expiresAt ?? now + 59000)}" data-state="${state}" data-closes-at="${close}" data-value="${stock.value}"${basis}>${names[key]} <strong>${num}원${state === 'delayed' ? ' (지연)' : ''}</strong>${diff}</p>`
  })
  return [`<section data-method="stock-usdt-usd-market-krw-v1" data-rendered-at="${iso(now)}" data-fx-observed-at="${iso(now - 900000)}">`, ...rows,
    '<footer>Binance · <a href="https://exchangerate.dev">Rates by Exchangerate.dev</a></footer></section>'].join('\n')
}

export function mockDomesticStocks(page: Page, sample: (now: number) => Partial<Record<StockKey, StockFixture>> = () => ({})) {
  return page.route('**/market-view/domestic-stocks', async route => {
    try {
      const now = await route.request().frame().evaluate(() => Date.now())
      await route.fulfill({ contentType: 'text/html', body: domesticStockView(now, sample(now)) })
    } catch (error) {
      if (!/Execution context was destroyed|Target page, context or browser has been closed/.test(String(error))) throw error
      await route.abort().catch(() => {})
    }
  })
}

const streamPath = '/market-view/domestic-stocks-stream'
const sources = { SAMSUNG: 'SMSN', SKHYNIX: 'SKHX', HYUNDAI: 'HYUNDAI' }
type StockSample = Partial<Record<StockKey, StockFixture>>
type MinuteBars = Record<string, number[][]>

function streamEvent(event: 'snapshot' | 'quotes', now: number, overrides: StockSample, bars: MinuteBars, approximate?: Record<string, number[]>, daily?: MinuteBars) {
  const iso = (ms: number) => new Date(ms).toISOString()
  const items = (Object.keys(sources) as (keyof typeof sources)[]).map(key => {
    const stock = overrides[key] ?? defaultStock
    const identity = { instrumentId: `binance:${key}USDT`, sourceInstrument: `hyperliquid:xyz:${sources[key]}` }
    if (stock.value === null) return { ...identity, state: 'unavailable' }
    const comparison = stock.comparison
    return {
      ...identity, state: 'available', value: stock.value, asOf: iso(stock.observedAt ?? now - 200),
      expiresAt: iso(stock.expiresAt ?? now + 29_000), fxObservedAt: iso(now - 1000),
      ...(comparison && {
        closesAt: comparison.closesAt ?? iso(now - 86_400_000), baselineKrw: comparison.baseline,
        absolute: comparison.absolute, percent: comparison.percent, basisFxSource: comparison.source,
      }),
    }
  })
  const series = Object.fromEntries(Object.values(sources).map(coin => {
    const key = `hyperliquid:xyz:${coin}`
    return [key, bars[key] ?? []]
  }))
  const flags = approximate && Object.fromEntries(Object.keys(series).map(key => [key, approximate[key] ?? []]))
  const dailyBars = daily && Object.fromEntries(Object.keys(series).map(key => [key, daily[key] ?? []]))
  return `event: ${event}\ndata: ${JSON.stringify({ items, bars: series, approximate: flags, dailyBars })}\n\n`
}

// A build reads the same stream from the public API instead of the development proxy.
export const publicStreamPath = '/api/v1/market-display/hyperliquid-krw/stream'

export function mockDomesticStockStream(page: Page, sample: (now: number) => StockSample = () => ({}), bars: (now: number) => MinuteBars = () => ({})) {
  return page.route(url => url.pathname.endsWith(streamPath) || url.pathname === publicStreamPath, async route => {
    try {
      const now = await route.request().frame().evaluate(() => Date.now())
      await route.fulfill({
        contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' },
        body: streamEvent('snapshot', now, sample(now), bars(now)),
      })
    } catch (error) {
      if (!/Execution context was destroyed|Target page, context or browser has been closed/.test(String(error))) throw error
      await route.abort().catch(() => {})
    }
  })
}

export async function controlDomesticStockStream(page: Page) {
  await page.addInitScript(path => {
    const state = { controllers: [] as ReadableStreamDefaultController<Uint8Array>[] }
    Object.assign(window, { domesticTestStream: state })
    const fetchOriginal = window.fetch
    window.fetch = (input, init) => {
      if (new URL(input instanceof Request ? input.url : input, location.href).pathname !== path) return fetchOriginal(input, init)
      const body = new ReadableStream<Uint8Array>({ start: controller => { state.controllers.push(controller) } })
      return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }))
    }
  }, streamPath)
  type TestWindow = Window & { domesticTestStream: { controllers: ReadableStreamDefaultController<Uint8Array>[] } }
  return {
    connections: () => page.evaluate(() => (window as TestWindow).domesticTestStream.controllers.length),
    close: () => page.evaluate(() => {
      const controller = (window as TestWindow).domesticTestStream.controllers.at(-1)
      if (!controller) throw new Error('Missing stream controller')
      controller.close()
    }),
    send: async (event: 'snapshot' | 'quotes', sample: StockSample = {}, bars: MinuteBars = {}, approximate?: Record<string, number[]>, daily?: MinuteBars) => {
      const now = await page.evaluate(() => Date.now())
      await page.evaluate(frame => {
        const controller = (window as TestWindow).domesticTestStream.controllers.at(-1)
        if (!controller) throw new Error('Missing stream controller')
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode(frame.slice(0, 8)))
        controller.enqueue(encoder.encode(frame.slice(8)))
      }, streamEvent(event, now, sample, bars, approximate, daily))
    },
  }
}

export async function controlDomesticKrwStream(page: Page) {
  await page.addInitScript(() => {
    const state = { requests: [] as string[], controllers: [] as ReadableStreamDefaultController<Uint8Array>[] }
    Object.assign(window, { unifiedTestStream: state })
    const fetchOriginal = window.fetch
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href)
      if (url.pathname !== '/market-view/domestic-krw-stream') return fetchOriginal(input, init)
      state.requests.push(url.search)
      const body = new ReadableStream<Uint8Array>({ start: controller => { state.controllers.push(controller) } })
      return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }))
    }
  })
  type TestWindow = Window & { unifiedTestStream: { requests: string[]; controllers: ReadableStreamDefaultController<Uint8Array>[] } }
  return {
    requests: () => page.evaluate(() => (window as TestWindow).unifiedTestStream.requests),
    close: () => page.evaluate(() => {
      const controller = (window as TestWindow).unifiedTestStream.controllers.at(-1)
      if (!controller) throw new Error('Missing stream controller')
      controller.close()
    }),
    send: (event: 'snapshot' | 'quotes', packet: Record<string, unknown>, instrument?: string) =>
      page.evaluate(({ frame, search }) => {
        const { controllers, requests } = (window as TestWindow).unifiedTestStream
        const index = search === null ? controllers.length - 1 : requests.lastIndexOf(search)
        controllers[index].enqueue(new TextEncoder().encode(frame))
      }, { frame: `event: ${event}\ndata: ${JSON.stringify(packet)}\n\n`, search: instrument ? '?' + new URLSearchParams({ instrument }) : null }),
  }
}
