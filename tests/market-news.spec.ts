import { expect, marketFixtures, test } from './market-browser-fixture'

test('disclosures show while the server has it, as plain text with safe links, and leaves when it closes', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install({ time: new Date('2026-12-25T03:00:00Z') })
  let open = false
  const line = { kind: 'disclosure', source: { id: 'dart' }, publisher: '언론사', publishedOn: '2026-12-25', seenAt: '2026-12-25T01:15:00Z' }
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: open }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => open ? route.fulfill({ json: { items: [
    { ...line, id: 'a', title: '삼성전자, <b>제목</b>', url: 'https://example.com/a', assetId: 'samsung-binance' },
    { ...line, id: 'b', title: '열 수 없는 주소', url: 'javascript:alert(1)' },
    { ...line, id: 'c', title: 'FOMC statement', url: 'https://example.com/c', source: { id: 'fed-press' }, publishedOn: '2026-12-24', publishedAt: '2026-12-23T19:00:00Z' },
    { ...line, id: 'e', kind: 'news', title: '새 칩 공개', originalTitle: 'New Chip Unveiled', titleTranslation: { model: 'm', madeAt: '2026-12-24T00:00:00Z' }, url: 'https://example.com/e', source: { id: 'gdelt-en' }, publisher: 'Example Times', publishedOn: '2026-12-23' },
    { ...line, id: 'd', kind: 'news', title: '휴전 연장', url: 'https://example.com/d', source: { id: 'gdelt' }, publisher: '한국신문', publishedOn: '2026-12-23', topic: 'world', summary: '요약 글' },
  ] } }) : route.fulfill({ status: 503, json: { code: 'FEATURE_CLOSED' } }))
  await page.goto('/')
  const news = page.getByRole('complementary', { name: '뉴스' })
  await expect(page.locator('.market-board')).toBeVisible()
  await expect(news).toHaveCount(0)
  open = true
  await page.reload()
  const lines = news.getByRole('listitem')
  await expect(lines).toHaveCount(4)
  await expect(lines.first()).toContainText('<b>제목</b>')
  await expect(lines.first().locator('time')).toHaveText('오늘')
  await expect(lines.first().getByRole('link', { name: '삼성전자' })).toHaveAttribute('href', '/markets/samsung-electronics')
  await expect(lines.nth(1).locator('time')).toHaveText('12.24 04:00')
  await expect(lines.last()).toHaveText('휴전 연장 새 탭에서 열림해외한국신문12.23↗︎')
  await expect(lines.nth(2).locator('p')).toHaveText('Example TimesAI 번역12.23↗︎')
  await expect(lines.nth(2).getByRole('link', { name: '새 칩 공개 New Chip Unveiled 새 탭에서 열림' })).toHaveAttribute('title', 'New Chip Unveiled')
  await expect(news.getByText('AI 번역')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'GDELT Project' })).toHaveCount(0)
  await expect(lines.first()).not.toContainText('삼성전자, ')
  await news.getByRole('button', { name: '뉴스', exact: true }).click()
  await expect(lines).toHaveCount(3)
  // This server does not know kinds and answers with every line.
  const asked = page.waitForRequest(/\/news\?.*kind=disclosure/)
  await news.getByRole('button', { name: '공시' }).click()
  await asked
  await expect(lines).toHaveCount(1)
  await news.getByRole('button', { name: '전체' }).click()
  await expect(lines).toHaveCount(4)
  // Only the newspaper's line leaves the site, and its address opens no dialog.
  const away = news.locator('a[target="_blank"]')
  await expect(away).toHaveCount(2)
  await expect(away.first()).toHaveAttribute('href', 'https://example.com/e')
  await expect(away.last()).toHaveAttribute('href', 'https://example.com/d')
  await expect(away.last()).toHaveAttribute('rel', 'noopener')
  await page.goto('/?filing=d')
  await expect(lines).toHaveCount(4)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  open = false
  await page.clock.fastForward(76_000)
  await expect(news).toHaveCount(0)
  // The terms of this source ask for its name and link; they stand with the other sources.
  await page.goto('/data-sources')
  await expect(page.getByRole('link', { name: 'GDELT Project' })).toHaveAttribute('href', 'https://www.gdeltproject.org/')
})

test('a filing opens over the page from its line and from its address, as plain text, and going back closes it', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const id = '0b9c1f52-6a44-4c1e-9b0e-3f6d2a7c8e11', lost = '0b9c1f52-6a44-4c1e-9b0e-3f6d2a7c8e12'
  const line = { kind: 'disclosure', source: { id: 'dart' }, publisher: 'DART', publishedOn: '2026-12-24', seenAt: '2026-12-24T01:15:00Z' }
  const items = [{ ...line, id, title: '주식 소각 결정', url: 'https://example.com/a', assetId: 'samsung-binance', hasBody: true },
    { ...line, id: lost, title: '읽지 못한 공시', url: 'https://example.com/b', hasBody: true }, { ...line, id: 'c', title: '본문 없는 공시', url: 'https://example.com/c', hasBody: false },
    { ...line, id: 'd', title: '두산에너빌리티, 공급계약 체결 (정정)', url: 'https://example.com/d', hasBody: false, highlights: [{ label: '계약금액(원)', value: '1,205,568,000,625' }, { label: '매출액대비(%)', value: '10.68' }] },
    { ...line, id: 'e', title: '두산에너빌리티, 주식 소각 결정', url: 'https://example.com/e', hasBody: false, highlights: [{ label: '소각 금액', value: '146,701,455,500' }] }]
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: true }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => route.fulfill({ json: { items } }))
  await page.route(`**/api/v1/news/${lost}`, route => route.fulfill({ status: 404, json: { code: 'NEWS_NOT_FOUND' } }))
  await page.route(`**/api/v1/news/${id}`, route => route.fulfill({ json: { ...items[0], body: { truncated: true, highlights: [{ label: '소각예정금액(원)', value: '146,701,455,500' }], blocks: [
    { type: 'group', label: '1. 종류와 수', rows: [{ label: '보통주식 (주)', value: '2,000,000' }] }, { type: 'later', label: '모르는 블록' }, { type: 'text', text: '<b>굵게</b>' }] } } }))
  await page.goto('/')
  const news = page.getByRole('complementary', { name: '뉴스' }), dialog = page.getByRole('dialog')
  // A value is shortened only under the exact name it is known by.
  await expect(news.getByRole('listitem').filter({ hasText: '두산에너빌리티, 공급계약 체결 1조 2,056억원 (정정)' })).not.toContainText('10.68')
  await expect(news.getByRole('link', { name: '두산에너빌리티, 주식 소각 결정', exact: true })).toBeVisible()
  await news.getByRole('link', { name: '주식 소각 결정', exact: true }).click()
  await expect(dialog).toContainText('146,701,455,500약 1,467억원')
  await expect(dialog.getByText('2,000,000', { exact: true })).toBeVisible()
  await expect(dialog).toContainText('<b>굵게</b>')
  await expect(dialog).not.toContainText('모르는 블록')
  await expect(dialog.getByText('이하 생략')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'DART 원문' })).toHaveAttribute('href', 'https://example.com/a')
  await page.reload()
  await expect(dialog).toContainText('146,701,455,500')
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL('/')
  await page.goto(`/?filing=${lost}`)
  await expect(dialog.getByRole('alert')).toHaveText('내용을 불러오지 못했습니다')
  await expect(dialog.getByRole('link', { name: 'DART 원문' })).toHaveAttribute('href', 'https://example.com/b')
  await dialog.getByRole('button', { name: '닫기' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL('/')
})

test('an article opens over the page with its whole summary and the prices already here of the assets it is about, and asks for nothing', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const line = { kind: 'news', source: { id: 'voa-korean' }, publisher: '한국신문', publishedOn: '2026-12-24', seenAt: '2026-12-24T01:15:00Z', hasBody: false }
  const summary = `<b>요약</b> ${'긴 글 '.repeat(60)}끝`
  const items = [{ ...line, id: 'a', title: '반도체 소식', url: 'https://example.com/a', summary, publishedAt: '2026-12-24T01:00:00Z', assetId: 'nvda', assetIds: ['nvda', 'samsung-binance', 'aapl', 'tsla', 'unknown'] },
    { ...line, id: 'b', title: '다른 소식', url: 'https://example.com/b', assetId: null },
    { ...line, id: 'c', kind: 'disclosure', source: { id: 'fed-press' }, publisher: '미국 연방준비제도', title: 'Federal Reserve issues FOMC statement', url: 'https://example.com/c' }]
  const bodies: string[] = []
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: true }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => route.fulfill({ json: { items, nextBefore: null } }))
  await page.route('**/api/v1/news/*', route => { bodies.push(route.request().url()); return route.fulfill({ status: 404, json: {} }) })
  await page.goto('/')
  const news = page.getByRole('complementary', { name: '뉴스' }), dialog = page.getByRole('dialog'), related = dialog.getByRole('list', { name: '관련 종목' }).getByRole('listitem')
  const opener = news.getByRole('link', { name: '반도체 소식' })
  await expect(news).not.toContainText('요약')
  await opener.click()
  await expect(dialog).toContainText(summary)
  await expect(dialog).toContainText('한국신문2026.12.24 10:00')
  await expect(related).toHaveCount(3)
  await expect(related.first()).toContainText('엔비디아')
  const original = dialog.getByRole('link', { name: '원문 기사 보기' })
  await expect(original).toHaveAttribute('href', 'https://example.com/a')
  await expect(original).toHaveAttribute('target', '_blank')
  await expect(original).toHaveAttribute('rel', 'noopener noreferrer')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
  await news.getByRole('link', { name: '다른 소식' }).click()
  await expect(original).toBeVisible()
  await expect(related).toHaveCount(0)
  await page.mouse.click(5, 5)
  await expect(dialog).toHaveCount(0)
  await news.getByRole('link', { name: '연준, FOMC 성명 발표' }).click()
  await expect(dialog).toContainText('Federal Reserve issues FOMC statement')
  await expect(dialog.getByRole('link', { name: '미국 연방준비제도 원문' })).toHaveAttribute('href', 'https://example.com/c')
  await page.keyboard.press('Escape')
  await opener.click()
  await related.first().getByRole('link').click()
  await expect(page).toHaveURL('/markets/nvidia')
  await expect(dialog).toHaveCount(0)
  // The page of an asset does not send its reader to itself.
  await page.getByRole('region', { name: / 뉴스$/ }).getByRole('link', { name: '반도체 소식' }).click()
  await expect(related.first()).toContainText('삼성전자')
  expect(bodies).toEqual([])
})

test('older news follows at the end of the list and in a tab with few lines, once each, and stays when the first page is read again', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install({ time: new Date('2026-12-25T03:00:00Z') })
  const at = (n: number) => new Date(Date.parse('2026-12-24T12:00:00Z') - n * 60_000).toISOString()
  const line = (n: number) => ({ id: `n${n}`, kind: 'disclosure', source: { id: n === 95 ? 'fed-press' : 'dart' }, publisher: 'DART', title: `글 ${n}`, url: `https://example.com/${n}`, publishedOn: '2026-12-24', seenAt: at(n) })
  const lines = Array.from({ length: 200 }, (_, index) => line(index))
  const asked: (string | null)[] = []
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: true }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => {
    const before = new URL(route.request().url()).searchParams.get('before')
    asked.push(before)
    // Pages overlap by one line, as when a line arrives between two reads.
    const from = before ? lines.findIndex(item => item.id === before) : 0, items = lines.slice(from, from + 30)
    return route.fulfill({ json: { items, nextBefore: lines.length > from + 30 ? items.at(-1)?.id : null } })
  })
  await page.goto('/')
  const news = page.getByRole('complementary', { name: '뉴스' }), rows = news.getByRole('listitem')
  await expect(rows).toHaveCount(30)
  await news.getByRole('list').evaluate(list => list.scrollTo(0, list.scrollHeight))
  await expect(rows).toHaveCount(59)
  expect(asked).toEqual([null, 'n29'])
  await news.getByRole('button', { name: '뉴스', exact: true }).click()
  await expect(rows).toHaveText([/글 95/])
  await expect.poll(() => asked.length).toBe(5)
  await news.getByRole('button', { name: '전체' }).click()
  await expect(rows).toHaveCount(146)
  lines.unshift(line(-1))
  await page.clock.fastForward(61_000)
  await expect(news.getByRole('button', { name: '새 글 1개' })).toBeVisible()
  await expect(rows).toHaveCount(146)
  expect(asked).toEqual([null, 'n29', 'n58', 'n87', 'n116', null])
  await news.getByRole('button', { name: '새 글 1개' }).click()
  await expect(rows).toHaveCount(147)
})

test('under a chart stand only the lines about that stock, and a stock is said to have none only once that is known', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const line = (id: string) => ({ id, kind: 'disclosure', source: { id: 'dart' }, publisher: 'DART', title: `${id} 글`, url: `https://example.com/${id}`, publishedOn: '2026-12-24', seenAt: '2026-12-24T01:15:00Z', assetId: id.split('-')[0] })
  const lines: Record<string, unknown[]> = { nvda: Array.from({ length: 9 }, (_, index) => line(`nvda-${index}`)), tsla: [line('tsla-0')] }
  const held: Record<string, (status?: number) => void> = {}, asked: (string | null)[] = []
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: true }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', async route => {
    const asset = new URL(route.request().url()).searchParams.get('assetId')
    asked.push(asset)
    const status = await new Promise<number | undefined>(resolve => { held[asset ?? ''] = resolve })
    await route.fulfill({ status: status ?? 200, json: { items: lines[asset ?? ''] ?? [], nextBefore: null } }).catch(() => {})
  })
  await page.goto('/practice?market=binance-nvda')
  const news = page.getByRole('region', { name: / 뉴스$/ }), rows = news.getByRole('listitem'), none = page.getByText('최근 뉴스가 없어요.')
  const order = page.getByRole('form', { name: '개인 모의매매 주문' })
  const choose = (name: string) => page.locator('.terminal-instruments').getByRole('button', { name }).first().click()
  // Where they lie on the page, however far it is scrolled.
  const places = () => order.evaluate(form => [form, ...form.querySelectorAll('.terminal-submit')].map(part => { const { x, y, width, height } = part.getBoundingClientRect(); return [x, y + scrollY, width, height] }))
  await expect(page.locator('.candle-canvas')).toBeVisible()
  await expect.poll(() => asked).toEqual(['nvda'])
  await expect(none).toHaveCount(0)
  const before = await places()
  held.nvda?.()
  await expect(rows).toHaveCount(8)
  await expect(news.getByRole('heading', { name: '엔비디아 뉴스' })).toBeVisible()
  expect(await places()).toEqual(before)
  await news.getByRole('button', { name: '더 보기' }).click()
  await expect(rows).toHaveCount(9)
  await expect(news.getByRole('button', { name: '더 보기' })).toHaveCount(0)
  // The answer for a stock left behind comes last and is dropped.
  await choose('테슬라')
  await expect.poll(() => asked).toEqual(['nvda', 'tsla'])
  await expect(rows).toHaveCount(0)
  await choose('애플')
  await expect.poll(() => asked).toEqual(['nvda', 'tsla', 'aapl'])
  await expect(none).toHaveCount(0)
  held.aapl?.()
  held.tsla?.()
  await expect(none).toBeVisible()
  await expect(rows).toHaveCount(0)
  expect(asked).not.toContain(null)
  // The market page of a stock has the same; a failed read says nothing.
  const readsOfTesla = () => asked.filter(asset => asset === 'tsla').length
  await page.goto('/markets/tesla')
  await expect.poll(readsOfTesla).toBe(2)
  held.tsla?.()
  await expect(rows).toHaveText([/tsla-0 글/])
  await page.reload()
  await expect.poll(readsOfTesla).toBe(3)
  held.tsla?.(500)
  await expect(news).toHaveCount(0)
  await expect(none).toHaveCount(0)
})

test('the news beside the market stays beside the page of an asset with its tab, opens a filing once, and leaves when it closes', async ({ page }) => {
  await marketFixtures(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const id = '0b9c1f52-6a44-4c1e-9b0e-3f6d2a7c8e11'
  const item = { id, kind: 'disclosure', source: { id: 'dart' }, publisher: 'DART', title: '주식 소각 결정', url: 'https://example.com/a', publishedOn: '2026-12-24', seenAt: '2026-12-24T01:15:00Z', assetId: 'tsla', hasBody: true }
  let open = true
  const lists: (string | null)[] = []
  await page.route('**/api/v1/site-status', route => route.fulfill({ json: { maintenance: false, features: { news: open }, capabilities: { news: 1 } } }))
  await page.route('**/api/v1/news?**', route => {
    const asked = new URL(route.request().url()).searchParams
    if (!asked.has('assetId')) lists.push(asked.get('kind'))
    return route.fulfill({ json: { items: [item], nextBefore: null } })
  })
  await page.route(`**/api/v1/news/${id}`, route => route.fulfill({ json: { ...item, body: { blocks: [{ type: 'text', text: '본문' }] } } }))
  await page.goto('/')
  const side = page.getByRole('complementary', { name: '뉴스' }), tab = side.getByRole('button', { name: '공시' }), detail = page.locator('.asset-detail')
  await tab.click()
  await page.locator('.market-board-main a[href="/markets/tesla"]').first().click()
  await expect(detail).toBeVisible()
  await expect(tab).toHaveAttribute('aria-pressed', 'true')
  expect(lists).toEqual([null, 'disclosure'])
  await page.getByRole('region', { name: / 뉴스$/ }).getByRole('link', { name: '주식 소각 결정' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toContainText('본문')
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goBack()
  await expect(page.locator('.market-board')).toBeVisible()
  await expect(tab).toHaveAttribute('aria-pressed', 'true')
  open = false
  await page.goto('/markets/tesla')
  await expect(detail).toBeVisible()
  await page.waitForTimeout(800)
  await expect(page.locator('[data-side-fold], .chat-column')).toHaveCount(0)
  await expect(side).toHaveCount(0)
  const { left, right } = await detail.evaluate(box => { const { left, right } = box.getBoundingClientRect(); return { left, right } })
  expect([right - left, left]).toEqual([1200, 120])
})
