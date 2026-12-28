import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { optionalEquities } from '../src/lib/market/optional-equities'
import { movedPages, movedPath } from '../src/lib/site/page-paths'
import { marketPageAssets } from '../src/lib/detail-assets'

const site = 'https://xn--950bq1nn2k.kr'

test('the build gives public pages their own title and canonical, and a sitemap of only those pages', async () => {
  const dist = test.info().outputPath('dist')
  await build({ mode: 'browser-test', logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
  const read = (file: string) => readFileSync(join(dist, file), 'utf8')
  const title = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1]
  const canonical = (html: string) => [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map(match => match[1])

  const home = read('index.html')
  expect(title(home)).toBe('24시간 주식 시세 - 삼성전자·하이닉스 야간·주말 실시간 | 오르네')
  expect(canonical(home)).toEqual([`${site}/`])
  expect(JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(home)?.[1] ?? 'null')).toMatchObject({ '@type': 'WebSite', name: '오르네', alternateName: 'ORNE' })

  for (const [path, expected] of [
    ['/markets/samsung-electronics', '삼성전자 24시간 시세, 야간·주말 실시간 차트 | 오르네'],
    ['/markets/nvidia', '엔비디아 24시간 시세, 주말 실시간 차트 | 오르네'],
    ['/markets/micron', '마이크론 24시간 시세, 주말 실시간 차트 | 오르네'],
    ['/markets/koru', 'KORU(코루) 실시간 시세, 24시간 차트 | 오르네'],
    ['/markets/kodex-200', 'KODEX 200 ETF 실시간 시세, 24시간 차트 | 오르네'],
    ['/markets/openai', 'OpenAI 주식 가격, 상장 전 24시간 추정가 | 오르네'],
    ['/markets/bitcoin', '비트코인 실시간 시세, 24시간 차트 | 오르네'],
    ['/about', '오르네 소개'],
  ] as const) {
    const html = read(`${path}/index.html`)
    expect(title(html)).toBe(expected)
    expect(canonical(html)).toEqual([site + path])
    expect(html).toContain(`<meta property="og:url" content="${site + path}" />`)
    expect(html).not.toMatch(/noindex|ld\+json/)
  }

  // Unknown and private addresses share this file.
  const other = read('app.html')
  expect(title(other)).toBe('오르네')
  expect(other).toContain('<meta name="robots" content="noindex, nofollow" />')
  expect(canonical(other)).toEqual([])

  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => (match[1] ?? '').replace(site, ''))
  expect(listed).toEqual(expect.arrayContaining(['/', '/about', '/data-sources', '/markets/sk-hynix', '/markets/micron', '/markets/sandisk', '/markets/intel']))
  expect(new Set(listed).size).toBe(listed.length)
  for (const path of listed) {
    expect(path).toMatch(/^\/(?:about|data-sources|markets\/[a-z0-9-]+)?$/)
    expect(canonical(read(`${path}/index.html`)), path).toEqual([site + path])
  }
  for (const { id } of optionalEquities.filter(asset => asset.venue === 'bitget')) {
    expect(listed).not.toContain(`/markets/${id}`)
    expect(existsSync(join(dist, 'markets', id))).toBe(false)
  }
  expect(read('robots.txt')).toContain(`Sitemap: ${site}/sitemap.xml`)
})

test('every earlier address goes to its page of today in one permanent step', () => {
  const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { redirects: { source: string; destination: string; permanent: boolean }[] }
  expect(redirects).toEqual([...movedPages].map(([source, destination]) => ({ source, destination, permanent: true })))
  expect(new Set(movedPages.values()).size).toBe(movedPages.size)
  const ids = new Set([...marketPageAssets, ...optionalEquities].map(asset => `/markets/${asset.id}`))
  for (const [from, to] of movedPages) {
    expect(movedPath(`${from}/`)).toBe(to)
    expect(movedPath(to), to).toBeUndefined()
    if (!from.startsWith('/markets/')) continue
    expect(ids.has(from), from).toBe(true)
    // A new name must not be the address of another asset.
    expect(ids.has(to), to).toBe(false)
  }
})
