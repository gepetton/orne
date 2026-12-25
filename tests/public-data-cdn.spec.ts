import { test, expect, type Page } from '@playwright/test'
import { arenaSession } from './arena-fixture'

const api = 'https://api.orne.test/api/v1'
const data = 'https://data.orne.test/api/v1'
const event = { id: 'bea-test', title: 'Personal Income and Outlays', scheduledAt: '2026-11-06T13:30:00Z', scheduledDate: '2026-11-06', scheduledEndDate: '2026-11-06', timePrecision: 'minute', country: 'US', status: 'scheduled', attribution: 'U.S. Bureau of Economic Analysis', sourceUrl: 'https://www.bea.gov/news/schedule', sourceTimezone: 'America/New_York', retrievedAt: '2026-11-05T20:00:00Z', referencePeriod: null, revision: 1 }

type Hits = { api: string[]; data: string[] }

async function hosts(page: Page, dataStatus: () => number | 'abort'): Promise<Hits> {
  const hits: Hits = { api: [], data: [] }
  const answer = (path: string) => path.startsWith('/releases') ? { items: [event] } : { items: [] }
  await page.route(`${api}/**`, route => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice('/api/v1'.length)
    hits.api.push(path)
    // arenaSession answers the signed-in member's own reads.
    if (path.startsWith('/auth/') || path === '/me' || path.startsWith('/me/')) return route.fallback()
    return route.fulfill({ json: answer(path) })
  })
  await page.route(`${data}/**`, route => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice('/api/v1'.length)
    hits.data.push(path)
    const status = dataStatus()
    if (status === 'abort') return route.abort('connectionrefused')
    return status === 200 ? route.fulfill({ json: answer(path) }) : route.fulfill({ status, body: 'edge' })
  })
  return hits
}

// Runs publicFetch inside the page so the module's tab state is the same one the screens use.
function fetchInPage(page: Page, paths: string[]) {
  return page.evaluate(async list => {
    const { publicFetch } = await import('/src/lib/market/public-data.ts')
    const statuses: number[] = []
    for (const path of list) statuses.push((await publicFetch('https://api.orne.test', path)).status)
    return statuses
  }, paths)
}

test.beforeEach(async ({ page }) => { await arenaSession(page) })

test('public schedule reads come from the data host while it answers', async ({ page }) => {
  const hits = await hosts(page, () => 200)
  await page.goto('/calendar?date=2026-11-06')
  await expect(page.getByRole('link', { name: event.title })).toBeVisible()
  expect(hits.data.filter(path => path === '/releases')).not.toHaveLength(0)
  expect(hits.api.filter(path => path.startsWith('/releases'))).toHaveLength(0)
})

for (const failure of [503, 403, 'abort'] as const) {
  test(`data host ${failure} falls back to the API host and stays there for the tab`, async ({ page }) => {
    const hits = await hosts(page, () => failure)
    await page.goto('/calendar?date=2026-11-06')
    await expect(page.getByRole('link', { name: event.title })).toBeVisible()
    expect(hits.api.filter(path => path === '/releases')).not.toHaveLength(0)
    const tried = hits.data.length
    expect(tried).toBeGreaterThan(0)
    expect(await fetchInPage(page, ['/instruments', '/sources'])).toEqual([200, 200])
    // The fallback window keeps later reads off the failing edge.
    expect(hits.data).toHaveLength(tried)
    await page.reload()
    await expect(page.getByRole('link', { name: event.title })).toBeVisible()
    expect(hits.data).toHaveLength(tried)
  })
}

test('member, stream, status and uncached reads always use the API host', async ({ page }) => {
  const hits = await hosts(page, () => 200)
  await page.goto('/calendar?date=2026-11-06')
  await expect(page.getByRole('link', { name: event.title })).toBeVisible()
  hits.data.length = 0
  hits.api.length = 0
  const kept = [
    '/me', '/me/competitions/c1/account', '/admin/competitions', '/auth/providers', '/site-status', '/stream',
    '/instruments/reference-prices?item=a', '/instruments/reference-prices/stream', '/instruments/btc/reference-price?currency=USD',
    '/instruments/btc/contract-quote', '/competitions/c1/leaderboard', '/competitions/c1/participants/p1/investments',
    '/indices/kospi-estimate', '/indices/kospi-estimate/history',
  ]
  expect(await fetchInPage(page, kept)).toEqual(kept.map(() => 200))
  expect(hits.data).toEqual([])
  expect(hits.api).toEqual(kept.map(path => path.split('?')[0]))
  const edge = ['/instruments', '/instruments/btc/candles?interval=1m', '/competitions/current', '/competitions/c1/spot-products', '/macro/snapshot?seriesId=x', '/fx/reference-rates', '/market-display/domestic-krw/quotes', '/market-display/day-lines', '/news/0b9c1f52-6a44-4c1e-9b0e-3f6d2a7c8e11']
  expect(await fetchInPage(page, edge)).toEqual(edge.map(() => 200))
  expect(hits.data).toEqual(edge.map(path => path.split('?')[0]))
  expect(hits.api).toHaveLength(kept.length)
})

test('public reads use one query order and carry no member credentials', async ({ page }) => {
  const requests: { url: string; authorization: string | null; cookie: string | null }[] = []
  await hosts(page, () => 200)
  await page.route(`${data}/instruments/**`, async route => {
    const headers = await route.request().allHeaders()
    requests.push({ url: route.request().url(), authorization: headers.authorization ?? null, cookie: headers.cookie ?? null })
    return route.fulfill({ json: { items: [] } })
  })
  await page.goto('/calendar?date=2026-11-06')
  await expect(page.getByRole('link', { name: event.title })).toBeVisible()
  await page.evaluate(async () => {
    const { publicFetch, canonicalQuery } = await import('/src/lib/market/public-data.ts')
    if (canonicalQuery('/a?b=1&a=2&b=0') !== '/a?a=2&b=1&b=0') throw new Error('query order')
    await publicFetch('https://api.orne.test', '/instruments/btc/reference-bars?limit=500&interval=1m&currency=USD', { headers: { Authorization: 'Bearer member' }, credentials: 'include' })
    await publicFetch('https://api.orne.test', '/instruments/btc/reference-bars?currency=USD&interval=1m&limit=500')
  })
  expect(requests.map(request => request.url)).toEqual([
    `${data}/instruments/btc/reference-bars?currency=USD&interval=1m&limit=500`,
    `${data}/instruments/btc/reference-bars?currency=USD&interval=1m&limit=500`,
  ])
  expect(requests.every(request => request.authorization === null && request.cookie === null)).toBe(true)
})
