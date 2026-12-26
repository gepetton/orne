import { requiredFixture } from './required-fixture'
import { controlDomesticStockStream } from './domestic-stock-fixture'
import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { arenaContest, arenaFixture, arenaSession, contestId } from './arena-fixture'
import { quotePriceText } from './quote-price'
const publicUrl = 'https://xn--950bq1nn2k.kr/markets/apple'
const uploadedUrl = 'https://k.kakaocdn.net/dn/test/quote-card.png'
type ShareTestWindow = Window & {
  kakaoCalls: unknown[]
  uploads: { mime: string; signature: number; width: number; height: number; text: string[]; candleColors: string[] }[]
  storyText: string[]
  failUpload: boolean
  waitForUpload?: () => Promise<void>
}
async function mockKakao(page: Page) {
  await page.addInitScript(url => {
    const state = Object.assign(window, { kakaoCalls: [] as unknown[], storyText: [] as string[], uploads: [] as ShareTestWindow['uploads'], failUpload: false })
    const textByCanvas = new WeakMap<HTMLCanvasElement, string[]>()
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (this.canvas.width === 1080) state.storyText.push(value)
      const lines = textByCanvas.get(this.canvas) ?? []
      lines.push(value)
      textByCanvas.set(this.canvas, lines)
      fillText.call(this, value, ...args)
    }
    const bodies = new WeakMap<HTMLCanvasElement, string[]>()
    const fillRect = CanvasRenderingContext2D.prototype.fillRect
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
      if (!this.canvas.isConnected && width > 1.5 && ['#f04452', '#3182f6'].includes(String(this.fillStyle))) {
        const colors = bodies.get(this.canvas) ?? []
        colors.push(String(this.fillStyle))
        bodies.set(this.canvas, colors)
      }
      fillRect.call(this, x, y, width, height)
    }
    let cardText: string[] = [], candleColors: string[] = []
    const toBlob = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      cardText = textByCanvas.get(this) ?? []
      candleColors = bodies.get(this) ?? []
      toBlob.apply(this, args)
    }
    Object.assign(window, { Kakao: { init() {}, isInitialized: () => true, Share: {
      async uploadImage({ file }: { file: FileList }) {
        await (window as ShareTestWindow).waitForUpload?.()
        if (!(file instanceof FileList) || file.length !== 1) throw new Error('expected one upload file')
        const png = file[0]
        const header = new DataView(await png.slice(0, 24).arrayBuffer())
        state.uploads.push({ mime: png.type, signature: header.getUint32(0),
          width: header.getUint32(16), height: header.getUint32(20), text: cardText, candleColors })
        if (state.failUpload) throw new Error('upload unavailable')
        return { infos: { original: { url } } }
      },
      sendDefault: (data: unknown) => state.kakaoCalls.push(data),
    } } })
  }, uploadedUrl)
}
async function market(page: Page, available = true) {
  await page.route('https://api.orne.test/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/reference-prices')) return route.fulfill({ status: 404, json: {} })
    if (url.pathname.endsWith('/reference-price')) return route.fulfill({ json: { value: available ? '165000' : null, currency: url.searchParams.get('currency') ?? 'USD', status: available ? 'single_market' : 'unavailable', reasons: available ? [] : ['SOURCE_POLICY_UNRESOLVED'], asOf: new Date().toISOString(), change: available ? { absolute: '5000', percent: '3.125' } : null, changeBasis: { kind: 'regular_session_close_estimate', sessionDate: '2026-11-13' } } })
    if (/candles|reference-bars/.test(url.pathname)) return route.fulfill({ json: { status: available ? 'available' : 'unavailable', reasons: [], nextBefore: null, barType: 'sampled_converted_reference', items: available ? Array.from({ length: 50 }, (_, i) => ({ openTime: new Date(Date.UTC(2026, 10, 16, 0, i)).toISOString(), open: String(164000 + i * 20), high: String(164200 + i * 20), low: String(163950 + i * 20), close: String(164100 + i * 20), volume: '10' })) : [] } })
    return route.fulfill({ json: {} })
  })
  await mockKakao(page)
  await page.goto('/markets/apple?tracking=private#unused')
  await expect(page.getByRole('heading', { name: '애플', exact: true })).toBeVisible()
  if (available) await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toContain('165,000')
}
for (const width of [390, 1440]) {
  test(`copying the detail link shows a toast without moving the chart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await market(page)
    await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', /^5[01]$/)
    const copy = page.getByRole('button', { name: '링크 복사', exact: true })
    const chartTop = () => page.locator('.candle-chart').evaluate(el => el.getBoundingClientRect().top + window.scrollY)
    const top = await chartTop()
    await copy.click()
    const toast = page.getByRole('status').filter({ hasText: '링크를 복사했습니다.' })
    await expect(toast).toBeVisible()
    await expect(toast).toHaveCSS('position', 'fixed')
    expect(await chartTop()).toBe(top)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(publicUrl)
    await expect(toast).toHaveCount(0)
  })
}

test('story PNG has correct size, canonical URL and keyboard dismissal', async ({ page }) => {
  await market(page)
  const trigger = page.getByRole('button', { name: '인스타그램 스토리 공유', exact: true })
  await expect(page.locator('.candle-chart')).toHaveAttribute('data-bars', /^5[01]$/)
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '인스타그램 스토리 이미지' }), image = dialog.getByRole('img')
  await expect(image).toHaveAttribute('alt', /\$165,000\.00.*3.13%/)
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080)
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(1920)
  await dialog.getByRole('button', { name: '링크 복사', exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(publicUrl)
  const downloadWait = page.waitForEvent('download'); await dialog.getByRole('link', { name: '이미지 저장' }).click()
  const download = await downloadWait, bytes = await readFile(requiredFixture((await download.path())))
  expect(download.suggestedFilename()).toBe('orne-demo-aapl-usdc-story.png')
  expect(bytes.readUInt32BE(16)).toBe(1080); expect(bytes.readUInt32BE(20)).toBe(1920)
  await page.screenshot({ path: '/tmp/orne-story-share-light.png' })
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark')
  await expect(dialog.getByRole('link', { name: '이미지 저장' })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.screenshot({ path: '/tmp/orne-story-share-dark.png' })
  await image.screenshot({ path: '/tmp/orne-story-share-card.png' })
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused()
})
test('Kakao receives coherent quote and public detail URL without tracking', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await market(page)
  const kakao = page.getByRole('button', { name: '카카오톡 공유', exact: true })
  const copy = page.getByRole('button', { name: '링크 복사', exact: true })
  const left = requiredFixture(await kakao.boundingBox())
  const right = requiredFixture(await copy.boundingBox())
  expect(left).toMatchObject({ width: 44, height: 44, y: right.y })
  expect(left.x + left.width).toBe(right.x)
  expect(right.x + right.width).toBeLessThanOrEqual(320)
  let finishUpload!: () => void
  const pendingUpload = new Promise<void>(resolve => { finishUpload = resolve })
  await page.exposeFunction('waitForUpload', () => pendingUpload)
  await kakao.click()
  const dialog = page.getByRole('dialog', { name: '카카오톡 공유' })
  const send = dialog.getByRole('button', { name: '카카오톡으로 보내기' })
  await expect(dialog.getByRole('img')).toBeVisible()
  await expect(send).toBeDisabled()
  await expect(dialog.getByText('공유 이미지를 준비하고 있어요.')).toHaveCount(0)
  finishUpload()
  await expect(send).toBeEnabled()
  const uploads = await page.evaluate(() => (window as ShareTestWindow).uploads)
  expect(uploads).toHaveLength(1)
  const [card] = uploads
  expect(card).toMatchObject({ mime: 'image/png', signature: 0x89504e47 })
  expect(card.text.join(' ')).toContain('$165,000.00')
  expect(card.text.join(' ')).toContain('+3.13%')
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)).toEqual([])
  await send.click()
  const link = { mobileWebUrl: publicUrl, webUrl: publicUrl }
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)).toEqual([{
    objectType: 'feed', content: { title: '애플', description: '$165,000.00\u00a0(+3.13%)', imageUrl: uploadedUrl, imageWidth: card.width, imageHeight: card.height, link },
    buttons: [{ title: '오르네에서 보기', link }],
  }])
  await expect(page.locator('.asset-share-feedback')).toHaveCount(0)
  await expect(page.getByText('전송 완료', { exact: false })).toHaveCount(0)
})
test('sharing from a fifteen-minute chart reads five-minute candles once on demand', async ({ page }) => {
  await market(page)
  let reads = 0
  await page.route(/reference-bars\?.*interval=5m/, route => {
    reads++
    const time = Math.floor(Date.now() / 300000) * 300000
    return route.fulfill({ json: { status: 'available', reasons: [], barType: 'sampled_converted_reference',
      items: [{ openTime: new Date(time).toISOString(), open: '164989', high: '164992', low: '164980', close: '164982' }] } })
  })
  await page.getByRole('combobox', { name: '봉 주기' }).selectOption('15m')
  expect(reads).toBe(0)
  await page.getByRole('button', { name: '카카오톡 공유', exact: true }).click()
  await expect(page.getByRole('button', { name: '카카오톡으로 보내기' })).toBeEnabled()
  const [card] = await page.evaluate(() => (window as ShareTestWindow).uploads)
  expect(card.text).not.toContain('5분봉')
  expect(card.text).toEqual(expect.arrayContaining(['$164,980', '$164,990']))
  expect(card.text.filter(label => label === '$165,000.00')).toHaveLength(2)
  expect(card.text).not.toContain('$165,000')
  // The captured quote is above this candle. Its dashed line belongs at the top tick.
  const alternatingPixels = await page.getByRole('dialog').getByRole('img').evaluate(async node => {
    const img = node as HTMLImageElement
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Missing canvas context')
    ctx.drawImage(img, 0, 0)
    const row = ctx.getImageData(60, 109 * 3, 120, 1).data
    let starts = 0, previous = false
    for (let i = 0; i < row.length; i += 4) {
      const red = row[i] - row[i + 1] > 45
      if (red && !previous) starts++
      previous = red
    }
    return starts
  })
  expect(alternatingPixels).toBeGreaterThan(5)
  expect(card.candleColors).toEqual(['#3182f6'])
  expect(reads).toBe(1)
})

test('failed Kakao upload can be retried without sending an incomplete card', async ({ page }) => {
  await market(page)
  await page.evaluate(() => { (window as ShareTestWindow).failUpload = true })
  await page.getByRole('button', { name: '카카오톡 공유', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '카카오톡 공유' })
  const retry = dialog.getByRole('button', { name: '다시 준비하기' })
  await expect(retry).toBeVisible()
  expect(await page.evaluate(() => (window as ShareTestWindow).uploads)).toHaveLength(1)
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)).toEqual([])
  await page.evaluate(() => { (window as ShareTestWindow).failUpload = false })
  await retry.click()
  await expect(dialog.getByRole('button', { name: '카카오톡으로 보내기' })).toBeEnabled()
  expect(await page.evaluate(() => (window as ShareTestWindow).uploads)).toHaveLength(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)).toEqual([])
})
test('Kakao card opens under its button on wide screens and as a bottom sheet on phones', async ({ page }) => {
  await market(page)
  const button = page.getByRole('button', { name: '카카오톡 공유', exact: true })
  const dialog = page.getByRole('dialog', { name: '카카오톡 공유' })
  await button.click()
  await expect(dialog.getByRole('button', { name: '카카오톡으로 보내기' })).toBeEnabled()
  const anchor = requiredFixture(await button.boundingBox()), bubble = requiredFixture(await dialog.boundingBox())
  expect(bubble.y).toBeGreaterThan(anchor.y + anchor.height)
  expect(bubble.y - anchor.y - anchor.height).toBeLessThan(16)
  expect(Math.abs(bubble.x + bubble.width - anchor.x - anchor.width)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await button.click()
  await expect(dialog.getByRole('button', { name: '카카오톡으로 보내기' })).toBeEnabled()
  // The sheet slides up, so wait for it to settle on the bottom edge.
  await expect.poll(async () => { const sheet = requiredFixture(await dialog.boundingBox()); return [sheet.x, sheet.width, Math.round(sheet.y + sheet.height)] }).toEqual([0, 390, 844])
})
test('unavailable data exports honest missing values', async ({ page }) => {
  await market(page, false)
  await page.getByRole('button', { name: '카카오톡 공유', exact: true }).click()
  const link = { mobileWebUrl: publicUrl, webUrl: publicUrl }
  const dialog = page.getByRole('dialog', { name: '카카오톡 공유' })
  await expect(dialog.getByRole('img', { name: '애플 종목 표지' })).toBeVisible()
  await dialog.getByRole('button', { name: '카카오톡으로 보내기' }).click()
  expect(await page.evaluate(() => (window as ShareTestWindow).uploads)).toEqual([
    expect.objectContaining({ signature: 0x89504e47, width: 800, height: 440 }),
  ])
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)).toEqual([{
    objectType: 'feed', content: { title: '애플 종목 정보', imageUrl: uploadedUrl,
      imageWidth: 800, imageHeight: 440, link }, buttons: [{ title: '오르네에서 보기', link }],
  }])
  await page.getByRole('button', { name: '인스타그램 스토리 공유', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveAttribute('alt', /가격 미제공 등락 미제공/)
})
test('system share cancellation stays quiet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', { value: () => Promise.reject(new DOMException('cancelled', 'AbortError')) })
  })
  await market(page); await page.getByRole('button', { name: '인스타그램 스토리 공유', exact: true }).click()
  await page.getByRole('button', { name: '다른 앱으로 공유' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '이미지 저장' })).toBeVisible()
})
test('image generation failure retries', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob; 
    Object.assign(window, { failShareImage: true })
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) { if ((window as unknown as { failShareImage: boolean }).failShareImage && this.width === 1080) { callback(null); return }; return original.call(this, callback, ...args) }
  })
  await market(page); await page.getByRole('button', { name: '인스타그램 스토리 공유', exact: true }).click()
  await expect(page.getByRole('button', { name: '다시 만들기' })).toBeVisible()
  await page.evaluate(() => Object.assign(window, { failShareImage: false }))
  await page.getByRole('button', { name: '다시 만들기' }).click()
  await expect(page.getByRole('link', { name: '이미지 저장' })).toBeVisible()
})
test('SDK network failure exposes retry and clipboard remains usable', async ({ page }) => {
  await page.route('https://api.orne.test/**', r => r.fulfill({ status: 503, json: {} }))
  await page.route('https://t1.kakaocdn.net/**', r => r.abort())
  await page.goto('/markets/apple')
  await page.getByRole('button', { name: '카카오톡 공유', exact: true }).click()
  await expect(page.locator('.asset-share-feedback[role="alert"]')).toContainText('불러오지 못했습니다')
  await page.getByRole('button', { name: '링크 복사', exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(publicUrl)
})

test('open story keeps its captured price when the live quote changes', async ({ page }) => {
  await page.clock.install()
  await market(page)
  await page.getByRole('button', { name: '인스타그램 스토리 공유', exact: true }).click()
  const image = page.getByRole('dialog').getByRole('img')
  await expect(image).toHaveAttribute('alt', /\$165,000\.00/)
  const source = await image.getAttribute('src')
  await page.route('**/reference-price?**', route => route.fulfill({ json: {
    value: '170000', currency: new URL(route.request().url()).searchParams.get('currency'), status: 'single_market',
    reasons: [], asOf: new Date().toISOString(), change: { absolute: '10000', percent: '6.25' },
  } }))
  await page.clock.fastForward(31000)
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toContain('170,000')
  await expect(image).toHaveAttribute('alt', /\$165,000\.00.*3.13%/)
  await expect(image).toHaveAttribute('src', requiredFixture(source))
})

test('Samsung shares five-minute candles from minute history and preserves daily candles on Kakao', async ({ page }) => {
  const source = 'hyperliquid:xyz:SMSN'
  await page.route('https://api.orne.test/**', route => route.fulfill({ status: 503, json: {} }))
  // After the catch-all so its site-status answer, which turns the display socket on, wins.
  const stream = await controlDomesticStockStream(page)
  await mockKakao(page)
  const daily = [
    [Date.UTC(2026, 10, 23) / 1000, 99000, 104000, 98000, 103000],
    [Date.UTC(2026, 10, 24) / 1000, 103000, 104000, 99000, 100000],
    [Date.UTC(2026, 10, 25) / 1000, 100000, 103000, 99000, 102000],
  ]
  const encoded = Buffer.from(JSON.stringify(Object.fromEntries(
    ['SMSN', 'SKHX', 'HYUNDAI'].map(symbol => [`hyperliquid:xyz:${symbol}`, daily])
  ))).toString('base64')
  await page.route('**/market-view/domestic-stock-history-ohlc', route => route.fulfill({
    contentType: 'text/html', body: `<section data-method="hyperliquid-krw-daily-ohlc-v2" data-live-from="2026-11-25" data-provisional-day="2026-11-25"><samp data-bars="${encoded}"></samp></section>`,
  }))
  const path = '/markets/samsung-electronics'
  await page.goto(path)
  await expect.poll(stream.connections).toBe(1)
  const minute = Math.floor(await page.evaluate(() => Date.now()) / 300000) * 300 - 60
  await page.route('**/market-view/domestic-krw-minute-bars?**', route => route.fulfill({ json: {
    instrument: source, currency: 'KRW', interval: '1m', approximate: [], nextBefore: null,
    bars: [[minute - 300, 98000, 102000, 96000, 101000]],
  } }))
  await stream.send('snapshot', { SAMSUNG: { value: '102000', comparison: {
    baseline: '100000', absolute: '2000', percent: '2.00', source: 'provider',
  } } }, { [source]: [[minute - 60, 104000, 105000, 102000, 103000], [minute, 103000, 104000, 101000, 102000]] })
  await expect.poll(() => quotePriceText(page.getByTestId('quote-price'))).toBe('102,000원')
  const url = new URL(path, publicUrl).href
  const chart = page.getByRole('region', { name: '캔들 차트' })
  const kakao = page.getByRole('button', { name: '카카오톡 공유', exact: true })
  const preview = page.getByRole('dialog', { name: '카카오톡 공유' })
  for (const [index, colors] of [['#f04452', '#3182f6'], ['#f04452', '#3182f6', '#f04452']].entries()) {
    if (index === 1) await chart.getByRole('button', { name: '일', exact: true }).click()
    await expect(chart).toHaveAttribute('data-bars', index === 0 ? '2' : '3')
    await kakao.click()
    await preview.getByRole('button', { name: '카카오톡으로 보내기' }).click()
    const uploads = await page.evaluate(() => (window as ShareTestWindow).uploads)
    expect(uploads).toHaveLength(index + 1)
    const card = uploads[index]
    // A company card carries its name badge, not the company logo.
    expect(card.text).toEqual(['삼성', '전자', '삼성전자', '102,000원', '+2,000원(+2.00%)', '마감 대비',
      ...(index === 0 ? ['97,500원', '100,000원', '105,000원'] : ['일봉', '100,000원']), '102,000원',
      '선물 시세를 바탕으로 추정한 가격이에요.', expect.stringMatching(/^\d{2}:\d{2} 기준$/)])
    expect(card.candleColors).toEqual(colors)
    const calls = await page.evaluate(() => (window as ShareTestWindow).kakaoCalls)
    expect(calls[index]).toEqual({ objectType: 'feed', content: { title: '삼성전자', description: '102,000원\u00a0(+2.00%)', imageWidth: card.width,
      imageHeight: card.height, link: { mobileWebUrl: url, webUrl: url }, imageUrl: uploadedUrl },
      buttons: [{ title: '오르네에서 보기', link: { mobileWebUrl: url, webUrl: url } }] })
  }
  await page.getByRole('button', { name: '인스타그램 스토리 공유' }).click()
  const story = page.getByRole('dialog', { name: '인스타그램 스토리 이미지' })
  await expect(story.getByRole('img')).toHaveAttribute('alt', '삼성전자 스토리 미리보기')
  await expect(story.getByRole('link', { name: '이미지 저장' })).toBeVisible()
  expect(await page.evaluate(() => [...new Set((window as ShareTestWindow).storyText)])).toEqual([
    '오르네', '삼성전자', 'SMSN', '오르네에서 종목 보기', 'https://오르네.kr/markets/samsung-electronics',
  ])
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '링크 복사', exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url)

  await stream.send('quotes', { SAMSUNG: { value: null } }, {})
  await expect(page.getByTestId('quote-price')).toHaveCount(0)
  await kakao.click()
  await expect(preview.getByRole('img', { name: '삼성전자 종목 표지' })).toBeVisible()
  await preview.getByRole('button', { name: '카카오톡으로 보내기' }).click()
  expect(await page.evaluate(() => (window as ShareTestWindow).uploads.at(-1))).toMatchObject({ width: 800, height: 440 })
})

test('practice shares only the captured holdings return and a public link', async ({ page }) => {
  await arenaSession(page)
  await page.clock.install()
  await page.addInitScript(() => {
    const kakaoCalls: unknown[] = []
    Object.assign(window, { kakaoCalls, Kakao: {
      init() {}, isInitialized: () => true, Share: { sendDefault: (data: unknown) => kakaoCalls.push(data) },
    } })
  })
  let netReturnPercent: string | null = null
  const practiceUrl = new URL('/practice', publicUrl).href
  await page.route('https://api.orne.test/api/v1/me/personal-account', route => route.fulfill({ json: { id: 'private-account', mode: 'cashless_personal' } }))
  await page.route('https://api.orne.test/api/v1/me/personal-account/valuation-summary', route => route.fulfill({ json: {
    evaluatedAt: '2026-11-20T12:40:00Z', currency: 'KRW', positionCount: 1, status: netReturnPercent === null ? 'partial' : 'available',
    netProceedsKrw: '12345678', unrealizedNetKrw: netReturnPercent === null ? null : '555555',
    netReturnPercent,
  } }))
  await page.goto('/practice?private=account#ignored')
  const holdings = page.getByRole('region', { name: '내 계좌' })
  const story = holdings.getByRole('button', { name: '인스타그램 스토리 공유', exact: true })
  const kakao = holdings.getByRole('button', { name: '카카오톡 공유', exact: true })
  const copy = holdings.getByRole('button', { name: '공유 문구 복사', exact: true })
  const totals = holdings
  await expect(totals).toContainText('12,345,678원')
  for (const button of [story, kakao, copy]) await expect(button).toBeDisabled()

  netReturnPercent = '12.345'
  await page.clock.fastForward(16000)
  await expect(totals).toContainText('+12.35%')
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 1000 })
    const cardBox = requiredFixture((await totals.boundingBox()))
    const shareBox = requiredFixture((await copy.boundingBox()))
    expect(shareBox.x + shareBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width)
    expect(shareBox.width).toBe(28)
  }
  expect(await page.evaluate(() => (window as unknown as { kakaoCalls: unknown[] }).kakaoCalls)).toEqual([])
  await story.click()
  const dialog = page.getByRole('dialog', { name: '인스타그램 스토리 이미지' })
  const image = dialog.getByRole('img', { name: '모의매매 보유 수익률 +12.35% 스토리 미리보기' })
  await expect(image).toBeVisible()
  const downloadWait = page.waitForEvent('download')
  await dialog.getByRole('link', { name: '이미지 저장' }).click()
  const download = await downloadWait
  expect(download.suggestedFilename()).toBe('orne-practice-story.png')
  const bytes = await readFile(requiredFixture((await download.path())))
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920])
  netReturnPercent = '-4.2'
  await page.clock.fastForward(16000)
  await expect(totals).toContainText('-4.20%')
  await expect(image).toBeVisible()
  await dialog.getByRole('button', { name: '공유 문구 복사', exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`오르네 모의매매 보유 수익률 +12.35%\n${practiceUrl}`)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(story).toBeFocused()
  await copy.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`오르네 모의매매 보유 수익률 -4.20%\n${practiceUrl}`)
  await expect(page.getByRole('status').filter({ hasText: '링크를 복사했습니다.' })).toBeVisible()
  await kakao.click()
  const link = { mobileWebUrl: practiceUrl, webUrl: practiceUrl }
  const calls = await page.evaluate(() => (window as unknown as { kakaoCalls: unknown[] }).kakaoCalls)
  expect(calls).toEqual([{
    objectType: 'feed', content: {
      title: '모의매매 보유 수익률 -4.20%', description: '평가 시각 · 2026. 11. 20. 21:40 KST',
      imageUrl: new URL('/assets/brand/on-family/orne_app_light_512.png', publicUrl).href, link,
    }, buttons: [{ title: '오르네에서 보기', link }],
  }])
})

test('Arena shares the owner rank and public competition link on all three channels', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await mockKakao(page)
  let ranked = true
  // Live performance uses current account equity. The leaderboard can lag it.
  await page.route(`**/me/competitions/${contestId}/net-liquidation`, route => route.fulfill({ json: {
    competitionId: contestId, competitionStatus: 'running', reportingCurrency: 'KRW',
    evaluatedAt: '2026-11-28T00:01:00Z',
    valuation: ranked
      ? { status: 'available', reason: null, equityKrw: '12445670000', exits: [], currencies: [] }
      : { status: 'unavailable', reason: 'CURRENT_VALUATION_UNAVAILABLE', equityKrw: null, exits: [], currencies: [] },
  } }))
  await page.route(`**/me/competitions/${contestId}/leaderboard?limit=1`, route => route.fulfill({ json: {
    items: [], status: ranked ? 'available' : 'partial', evaluatedAt: '2026-11-28T00:00:00Z',
    mine: { participantId: 'p-1', rank: ranked ? 1234 : null, valuationStatus: 'available', returnPercent: '-12.34' },
  } }))
  await page.goto(`/arena/trade?contest=${contestId}`)
  const metrics = page.getByRole('region', { name: '내 계좌' }), card = page.locator('.mobile-account-card')
  const rank = page.locator(':is([aria-label="내 계좌"], .mobile-account-card)')
  const title = `Arena ${arenaContest.name} 내 순위 1234위`
  const url = new URL(`/arena?contest=${contestId}&view=leaderboard`, publicUrl).href
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    // A phone shows the same figures in the account card.
    const phone = width < 768
    if (phone) for (const text of ['12,445,670,000원', '+12,345.67%', '1234위']) await expect(card).toContainText(text)
    else for (const text of ['12,445,670,000원', '+12,345.67%', '내 순위1234위']) await expect(metrics).toContainText(text)
    const allFit = phone ? await card.locator('.mobile-account-value, .mobile-account-change, dd').evaluateAll(values => values.every(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      // The hidden label of the card's amount is not on screen.
      const lines = [...range.getClientRects()].filter(line => line.width > 1)
      return new Set(lines.map(line => Math.round(line.bottom / 8))).size === 1 && Math.max(...lines.map(line => line.right)) <= el.getBoundingClientRect().right + 1
    }))
      : await metrics.locator('.truncate').evaluateAll(values => values.every(el => el.scrollWidth <= el.clientWidth))
    expect(allFit).toBe(true)
    await expect(rank.getByRole('button', { name: '카카오톡 공유' })).toBeVisible()
    await expect(rank.getByRole('button', { name: '인스타그램 스토리 공유' })).toBeVisible()
    const share = requiredFixture((await rank.locator('.detail-share-actions').boundingBox()))
    if (phone) {
      const stats = requiredFixture((await card.locator('dl').boundingBox()))
      expect(share.y).toBeGreaterThanOrEqual(stats.y + stats.height)
    }
    expect(share.x + share.width).toBeLessThanOrEqual(width)
  }
  await rank.getByRole('button', { name: '순위 문구 복사' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`오르네 ${title}\n${url}`)
  await rank.getByRole('button', { name: '카카오톡 공유' }).click()
  expect(await page.evaluate(() => (window as ShareTestWindow).kakaoCalls.at(-1))).toMatchObject({
    content: { title, link: { webUrl: url, mobileWebUrl: url } },
  })
  await rank.getByRole('button', { name: '인스타그램 스토리 공유' }).click()
  await expect(page.getByRole('dialog').getByRole('img', { name: `${title} 스토리 미리보기` })).toBeVisible()
  await page.keyboard.press('Escape')
  ranked = false
  await page.reload()
  for (const text of ['평가 시세 확인 중', '수익률 —', '평가 대기']) await expect(card).toContainText(text)
  for (const button of await rank.getByRole('button').all()) await expect(button).toBeDisabled()
})

test('Instagram stays hidden on every share surface while Kakao and copy remain', { tag: '@instagram-off' }, async ({ page }, info) => {
  const instagram = page.getByRole('button', { name: '인스타그램 스토리 공유', includeHidden: true })
  const check = async (surface: string, copyLabel: string, widths: number[]) => {
    const actions = page.locator('.detail-share-actions')
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await expect(actions.getByRole('button', { name: '카카오톡 공유', exact: true })).toBeVisible()
      await expect(actions.getByRole('button', { name: copyLabel, exact: true })).toBeVisible()
      await expect(instagram).toHaveCount(0)
      const box = requiredFixture(await actions.boundingBox())
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: info.outputPath(`${surface}-${width}.png`) })
    }
  }
  await market(page)
  await check('detail', '링크 복사', [1440, 390, 320])

  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route(`**/me/competitions/${contestId}/leaderboard?limit=1`, route => route.fulfill({ json: {
    items: [], status: 'available', evaluatedAt: '2026-11-28T00:00:00Z',
    mine: { participantId: 'p-1', rank: 12, valuationStatus: 'available', returnPercent: '1.2' },
  } }))
  await page.goto(`/arena/trade?contest=${contestId}`)
  await check('arena', '순위 문구 복사', [1440, 390, 320])

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('https://api.orne.test/api/v1/me/personal-account', route => route.fulfill({ json: { id: 'private-account', mode: 'cashless_personal' } }))
  await page.route('https://api.orne.test/api/v1/me/personal-account/valuation-summary', route => route.fulfill({ json: {
    evaluatedAt: '2026-11-20T12:40:00Z', currency: 'KRW', positionCount: 1, status: 'available',
    netProceedsKrw: '12345678', unrealizedNetKrw: '555555', netReturnPercent: '12.345',
  } }))
  await page.goto('/practice')
  await check('practice', '공유 문구 복사', [1440, 1024])
  // The phone home shows the account card, which has no share buttons.
  await page.setViewportSize({ width: 390, height: 900 })
  await expect(page.locator('.mobile-account-card')).toBeVisible()
  await expect(instagram).toHaveCount(0)
})
