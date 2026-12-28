import { requiredFixture } from './required-fixture'
import { test, expect } from '@playwright/test'
import { arenaBuyingPower, arenaFixture, arenaProduct, arenaSession, contestId } from './arena-fixture'

test('no published competition never falls back to an example or auto-enrolls', async ({ page }) => {
  await arenaSession(page); const f = await arenaFixture(page, { empty: true })
  await page.goto('/arena'); await expect(page.getByRole('heading', { name: '현재 공개된 월간 대회가 없어요.' })).toBeVisible()
  await expect(page.getByRole('region', { name: '공개 대회 목록' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '새로고침', exact: true })).toHaveCount(0)
  await expect(page.getByText('824명 참가')).toHaveCount(0)
  await page.goto('/arena/trade'); await expect(page.getByRole('heading', { name: '현재 공개된 월간 대회가 없어요.' })).toBeVisible()
  expect(f.joins()).toBe(0)
  await page.goto('/me'); await expect(page.getByRole('heading', { name: '참가한 대회가 없어요' })).toBeVisible()
})
for (const width of [390, 1440]) {
  test(`Arena tab opens trading for a participant and the main button stays on the leaderboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await arenaSession(page)
    const fixture = await arenaFixture(page, { joined: true })
    await page.goto(`/arena?contest=${contestId}&view=rules`)
    const tab = page.getByRole('link', { name: '오르네 Arena', exact: true })
    await tab.click()
    await expect(page).toHaveURL(new RegExp(`/arena/trade\\?contest=${contestId}$`))
    const main = page.getByRole('link', { name: 'Arena 메인' })
    await expect(main).toHaveCSS('border-top-style', 'solid')
    await expect(main.locator('svg')).toHaveCount(0)
    await main.click()
    await expect(page.getByRole('link', { name: '리더보드', exact: true })).toHaveAttribute('aria-current', 'page')
    await page.reload()
    await expect(page.getByRole('link', { name: '거래하기', exact: true })).toBeVisible()
    expect(fixture.joins()).toBe(0)
  })
}

for (const width of [390, 1440]) {
  test(`Arena banner rechecks a server-assigned nickname before explicit consent at ${width}px`, async ({ page }) => {
    await arenaSession(page)
    const f = await arenaFixture(page)
    let nickname: string | null = null
    await page.route('**/api/v1/me/profile', route => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill({ json: { nickname } })
    })
    await page.setViewportSize({ width, height: 845 })
    await page.goto('/arena')
    const banner = page.locator('.arena-feature-banner')
    await expect(banner).toContainText('2026년 11월 1일 ~ 11월 30일')
    const enter = banner.getByRole('button', { name: '참가하기', exact: true })
    await expect(enter).toBeVisible()
    await expect(banner.getByText('닉네임 설정하기')).toHaveCount(0)
    await enter.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('닉네임을 확인할 수 없어요.')
    await expect(dialog.getByRole('textbox')).toHaveCount(0)
    await expect(dialog.getByRole('checkbox')).toHaveCount(0)
    nickname = '느긋한수달'
    await dialog.getByRole('button', { name: '다시 확인' }).click()
    await expect(dialog).toContainText('느긋한수달')
    await expect(dialog.getByRole('checkbox')).toHaveCount(0)
    await expect(dialog.getByText(/누구나 대회가 끝난 뒤에도/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: '닫기', exact: true })).toHaveCount(0)
    await expect(dialog).toHaveCSS('width', width === 390 ? '350px' : '420px')
    await page.keyboard.press('Escape')
    await expect(enter).toBeFocused()
    await enter.click()
    await dialog.getByRole('button', { name: '취소', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(f.joins()).toBe(0)
    await enter.click()
    const submit = dialog.getByRole('button', { name: '공개에 동의하고 참가하기', exact: true })
    await submit.click()
    await expect(banner.getByRole('link', { name: '거래하기' })).toBeVisible()
    expect(f.joins()).toBe(1)
  })
}

test('visit does not enroll; consent sends exact body and lost response is checked without a second POST', async ({ page }) => {
  await arenaSession(page); const f = await arenaFixture(page, { lost: true })
  await page.goto(`/arena/trade?contest=${contestId}`)
  await expect(page.getByRole('heading', { name: '이 대회에 아직 참가하지 않았어요.' })).toBeVisible()
  const submit = page.getByRole('button', { name: '공개에 동의하고 참가하기', exact: true })
  await expect(submit).toBeEnabled(); expect(f.joins()).toBe(0)
  await submit.click()
  await page.getByRole('button', { name: '참가 결과 확인', exact: true }).click()
  await expect(page.getByRole('form', { name: '대회 주문' })).toBeVisible()
  expect(f.joins()).toBe(1)
  await expect(page.getByLabel('내 대회 평가')).toHaveCount(0)
  const home = page.getByRole('link', { name: 'Arena 메인' })
  await expect(home).toHaveAttribute('href', `/arena?contest=${contestId}`)
  await home.click()
  await expect(page.getByRole('link', { name: '리더보드', exact: true })).toBeVisible()
})
test('public rankings retain server rank, paginate and never derive other members equity', async ({ page }) => {
  await arenaSession(page); const f = await arenaFixture(page)
  await page.goto('/arena')
  await expect(page.getByRole('heading', { name: '11월 월간 모의매매대회', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '공개 대회 목록' })).toHaveCount(0)
  await expect(page.locator('.leaderboard tbody tr')).toContainText('42느린복리+12.34%')
  await expect(page.getByRole('columnheader', { name: '닉네임' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '평가금액' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '111,234,567원' })).toBeVisible()
  await expect(page.locator('.leaderboard-caption time')).toHaveText('09:00 기준')
  await page.screenshot({ path: '/tmp/orne-arena-desktop.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  const table = page.locator('.arena-ranking-table')
  await expect(table.getByRole('cell', { name: '111,234,567원' })).toBeVisible()
  expect(await table.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(390)

  await page.getByRole('navigation', { name: '리더보드 페이지' }).getByRole('button', { name: '다음', exact: true }).click()
  await expect(page.locator('.leaderboard tbody tr')).toContainText('평가 대기평가중인사람—')
  await expect(page.locator('.leaderboard tbody tr td').nth(3)).toHaveText('—')
  await page.getByRole('button', { name: '친구', exact: true }).click()
  await expect(page.getByRole('navigation', { name: '친구 순위 페이지' })).toBeVisible()
  expect(f.requested).toContain(`/me/competitions/${contestId}/friends-leaderboard`)
})
test('leaderboard labels use participant positions across pages and filters', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route(url => /\/(?:friends-)?leaderboard$/.test(url.pathname) && url.searchParams.get('limit') === '10', route => {
    const url = new URL(route.request().url())
    const offset = Number(url.searchParams.get('offset'))
    const total = url.pathname.endsWith('/friends-leaderboard') ? 0 : url.searchParams.has('kind') ? 11 : 14
    const items = Array.from({ length: Math.min(10, total - offset) }, (_, index) => ({
      participantId: String(offset + index), nickname: '참가자', rank: 1, returnPercent: '0',
    }))
    return route.fulfill({ json: { items, eligibleCount: 14, evaluatedCount: 14, status: 'available', nextOffset: offset + 10 < total ? offset + 10 : null } })
  })
  await page.goto('/arena')
  const nav = page.getByRole('navigation', { name: '리더보드 페이지' })
  await expect(nav).toContainText('전체 14명 중 1–10명')
  await nav.getByRole('button', { name: '다음' }).click()
  await expect(nav).toContainText('전체 14명 중 11–14명')
  await expect(nav.getByRole('button', { name: '다음' })).toBeDisabled()
  await nav.getByRole('button', { name: '이전' }).click()
  await expect(nav).toContainText('전체 14명 중 1–10명')
  await page.getByRole('button', { name: 'AI', exact: true }).click()
  await expect(nav).toContainText('AI 1–10명')
  await nav.getByRole('button', { name: '다음' }).click()
  await expect(nav).toContainText('AI 11번째')
  await page.getByRole('button', { name: '친구', exact: true }).click()
  await expect(page.getByText('표시할 친구 순위가 없어요.')).toBeVisible()
  await expect(page.locator('.leaderboard-range')).toHaveCount(0)
})
test('running leaderboard refreshes the selected AI page without user input', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page)
  let rank = 12
  await page.route(url => url.pathname.endsWith(`/competitions/${contestId}/leaderboard`)
    && url.searchParams.get('limit') === '10' && url.searchParams.get('offset') === '10' && url.searchParams.get('kind') === 'bot', route =>
    route.fulfill({ json: {
      status: 'available', eligibleCount: 20, evaluatedCount: 20, nextOffset: null,
      items: [{ participantId: 'bot-test', nickname: '봇', kind: 'bot', rank, returnPercent: '3' }],
    } }))
  await page.clock.install()
  await page.goto('/arena?filter=bot')
  await page.getByRole('navigation', { name: '리더보드 페이지' }).getByRole('button', { name: '다음' }).click()
  const rankCell = page.locator('.leaderboard tbody tr td').first()
  await expect(rankCell).toHaveText('12')
  await expect(page.getByRole('button', { name: '순위 새로고침' })).toHaveCount(0)
  rank = 11
  await page.clock.fastForward(15_001)
  await expect(rankCell).toHaveText('11')
  await expect(page.getByRole('button', { name: 'AI', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('public rules filter coin contracts and show the products of every page at once', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  await page.route('**/competitions/*/*-products?**', route => {
    const nextPage = new URL(route.request().url()).searchParams.has('after')
    const newEquity = { ...arenaProduct, id: 'new-equity-rule', assetCategory: 'equity', assetId: 'new-equity', instrumentId: 'example:EQUITYUSDC', code: '신규 주식' }
    const silver = { ...arenaProduct, id: 'silver-rule', assetCategory: 'commodity', assetId: 'xag', marketId: 'binance-xag', instrumentId: 'binance:XAGUSDT', currency: 'USD' }
    const items = nextPage ? [arenaProduct, newEquity, silver] : ['ETH', 'SOL', 'XRP', 'DOGE', 'XAU', 'PAXG'].map(symbol => ({
      ...arenaProduct, id: symbol, assetId: symbol.toLowerCase(), marketId: `binance-${symbol.toLowerCase()}`,
      instrumentId: `binance:${symbol}USDT`, code: symbol, assetCategory: ['XAU', 'PAXG'].includes(symbol) ? 'commodity' : 'crypto',
    }))
    return route.fulfill({ json: { items, nextCursor: nextPage ? null : 'page2' } })
  })
  await page.goto(`/arena?contest=${contestId}&view=rules`)
  // Both pages are read at once. Silver sold in fractions is a futures price rule, which the server refuses as a spot order.
  const rules = page.locator('.arena-rules')
  await expect(rules.getByRole('region', { name: '국내 종목' }).getByRole('listitem')).toHaveText(['삼성전자'])
  await expect(rules.getByRole('region', { name: '기타 종목' }).getByRole('listitem')).toContainText(['신규 주식'])
  await expect(rules.getByRole('region', { name: '거래 종목' }).getByRole('region')).toHaveCount(2)
  await expect(rules.getByRole('navigation')).toHaveCount(0)
})

test('frozen product rules and per-competition visibility use actual APIs', async ({ page }) => {
  await arenaSession(page); const f = await arenaFixture(page, { joined: true })
  await page.goto(`/arena?contest=${contestId}&view=rules`)
  const rules = page.getByRole('region', { name: '11월 월간 대회 규칙' })
  // The contest states 0.001; an order is taken in whole shares.
  await expect(rules).toContainText('1주 단위로 주문합니다.')
  await expect(rules).not.toContainText('0.001')
  await expect(rules).toContainText('가상자금 1억원으로 시작해 11월 1일부터 11월 30일까지')
  await expect(rules).toContainText('체결 수수료는 0.02%, 상금은')
  await expect(rules).toContainText('11월 30일 24:00(한국 시간)에')
  await expect(rules).toContainText('체결 수수료가 있는 종목은 그 수수료도 손익에 반영됩니다.')
  await expect(rules.getByText('공동 1위가 두 명이면 다음은 3위입니다.')).toBeVisible()
  await expect(rules).not.toContainText(/선물|펀딩|증거금|청산|레버리지/)
  await expect(rules.getByRole('link', { name: '운영자에게 문의' })).toHaveAttribute('href', 'mailto:support@orne.kr')
  await expect(rules.getByRole('navigation')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rules.getByRole('region', { name: '국내 종목' })).toBeVisible()
  expect(await rules.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.goto(`/arena/trade?contest=${contestId}#positions-visibility`)
  const toggle = page.locator('.arena-activity-header').getByRole('switch', { name: '내 포지션 공개' })
  await expect(toggle).toBeEnabled()
  const info = page.getByRole('button', { name: '내 포지션 공개 안내' })
  const help = page.getByRole('dialog', { name: '내 포지션 공개' })
  await info.hover()
  await expect(help).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await info.click()
  await expect(help).toBeVisible()
  await info.click()
  await expect(help).toBeHidden()
  expect(f.visibilityWrites()).toBe(0)
  await expect(toggle).toHaveAttribute('aria-checked', 'false'); await toggle.click(); await expect(toggle).toHaveAttribute('aria-checked', 'true')
  f.failVisibility(true); await toggle.click(); await expect(page.locator('#positions-visibility').getByRole('alert')).toContainText('현재 공개 상태를 다시 확인')
  await expect(toggle).toHaveAttribute('aria-checked', 'true'); expect(f.visibilityWrites()).toBe(2)
  await page.goto('/me'); await expect(page.locator('.my-contest-row')).toContainText('11월 월간 대회')
})
test('failed catalog is a retryable error rather than an empty competition', async ({ page }) => {
  await arenaSession(page); const f = await arenaFixture(page, { readFailure: true })
  await page.goto('/arena'); await expect(page.getByRole('alert').first()).toBeVisible(); await expect(page.getByRole('heading', { name: '현재 공개된 월간 대회가 없어요.' })).toHaveCount(0)
  f.setReadFailure(false); await page.getByRole('button', { name: '다시 시도', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: '11월 월간 모의매매대회', exact: true })).toBeVisible()
})

test('public investment names are loaded on demand; no quantities or private fields are rendered',async({page})=>{
  await arenaSession(page);await arenaFixture(page)
  let requests=0
  await page.route(`https://api.orne.test/api/v1/competitions/${contestId}/participants/p2/investments`,route=>{
    requests++;expect(route.request().headers().authorization).toBeUndefined()
    return route.fulfill({json:{visibility:'public',names:['삼성전자','엔비디아'],quantity:'987654',entryPrice:'123456',side:'SHORT'}})
  })
  await page.goto('/arena');await expect(page.getByRole('button',{name:'느린복리 보유 종목 보기'})).toBeVisible();expect(requests).toBe(0)
  await page.getByRole('button',{name:'느린복리 보유 종목 보기'}).click()
  const dialog=page.getByRole('dialog',{name:'느린복리 보유 종목'})
  await expect(dialog.getByRole('list',{name:'공개 보유 종목'})).toHaveText('삼성전자엔비디아')
  await expect(dialog).not.toContainText('987654');await expect(dialog).not.toContainText('123456');await expect(dialog).not.toContainText('SHORT')
  await page.screenshot({path:'/tmp/orne-arena-public-investments.png'})
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0)
  const before=requests
  await page.getByRole('button',{name:'느린복리 보유 종목 보기'}).click()
  await expect.poll(()=>requests).toBeGreaterThan(before)
})

test('revocation hides names on refresh and private responses never render names',async({page})=>{
  await page.clock.install();await arenaSession(page);await arenaFixture(page)
  let hidden=false
  await page.route(`https://api.orne.test/api/v1/competitions/${contestId}/participants/p2/investments`,route=>route.fulfill({json:{visibility:hidden?'private':'public',names:['삼성전자']}}))
  await page.goto('/arena');await page.getByRole('button',{name:'느린복리 보유 종목 보기'}).click()
  const dialog=page.getByRole('dialog');await expect(dialog.getByText('삼성전자',{exact:true})).toBeVisible()
  hidden=true;await page.clock.fastForward(16000)
  await expect(dialog).toContainText('보유 종목을 공개하지 않은 참가자예요.')
  await expect(dialog.getByText('삼성전자',{exact:true})).toHaveCount(0)
})

test('failed investment lookup is retryable and distinct from public empty holdings',async({page})=>{
  await arenaSession(page);await arenaFixture(page)
  let fail=true
  await page.route(`https://api.orne.test/api/v1/competitions/${contestId}/participants/p2/investments`,route=>route.fulfill(fail?{status:503,json:{code:'UNAVAILABLE'}}:{json:{visibility:'public',names:[]}}))
  await page.goto('/arena');await page.getByRole('button',{name:'느린복리 보유 종목 보기'}).click()
  const dialog=page.getByRole('dialog');await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog).not.toContainText('현재 공개된 보유 종목이 없어요.')
  fail=false;await dialog.getByRole('button',{name:'다시 확인'}).click()
  await expect(dialog).toContainText('현재 공개된 보유 종목이 없어요.')
})


test('AI filter uses server pagination and keeps global rank through navigation', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page)
  const offsets: string[] = []
  await page.route(`https://api.orne.test/api/v1/competitions/${contestId}/leaderboard?**`, route => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('kind') !== 'bot') return route.fallback()
    expect(route.request().headers().authorization).toBeUndefined()
    const offset = requiredFixture(url.searchParams.get('offset')); offsets.push(offset)
    return route.fulfill({ json: { items: [{ participantId: 'bot-' + offset, kind: 'bot', nickname: null, rank: offset === '0' ? 7 : 42, returnPercent: '1.23', valuationStatus: 'available' }], eligibleCount: 80, evaluatedCount: 80, status: 'available', provisional: true, evaluatedAt: '2026-11-06T00:00:00Z', nextOffset: offset === '0' ? 10 : null } })
  })
  await page.goto(`/arena?contest=${contestId}&filter=bot`)
  const filter = page.getByRole('group', { name: '참가자 필터' }).getByRole('button', { name: 'AI', exact: true })
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.leaderboard tbody tr').first().locator('td').first()).toHaveText('7')
  await expect(page.getByText(/대회 평가 대상/)).toHaveCount(0)
  await page.getByRole('navigation', { name: '리더보드 페이지' }).getByRole('button', { name: '다음', exact: true }).click()
  await expect(page.locator('.leaderboard tbody tr').first().locator('td').first()).toHaveText('42')
  expect(offsets).toContain('10')
  await page.getByRole('link', { name: '대회 규칙', exact: true }).click()
  await page.getByRole('link', { name: '리더보드', exact: true }).click()
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.leaderboard tbody tr').first().locator('td').first()).toHaveText('7')
  await page.getByRole('button', { name: '전체', exact: true }).click()
  await expect(page.locator('.leaderboard')).toContainText('느린복리')
  await filter.click(); await expect(page.locator('.leaderboard tbody tr').first().locator('td').first()).toHaveText('7')
  await page.screenshot({ path: '/tmp/orne-arena-ai-filter.png', fullPage: true })
})


test('my performance reads owner mine on demand, preserving final KRW values and global rank', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  let requests = 0
  await page.route(`https://api.orne.test/api/v1/me/competitions/${contestId}/leaderboard?**`, route => {
    requests++; expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { items: [{ participantId: 'other', rank: 1, returnPercent: '99' }], mine: { participantId: 'p-1', rank: 42, equityKrw: '100012345.678901', totalPnl: '12345.678901', returnPercent: '0.012345678901', valuationStatus: 'available' }, status: 'available', provisional: false, evaluatedAt: '2026-12-01T00:00:00+09:00', eligibleCount: 80, evaluatedCount: 80 } })
  })
  await page.goto('/me'); await expect(page.getByRole('button', { name: '성과 보기' })).toBeVisible(); expect(requests).toBe(0)
  await page.getByRole('button', { name: '성과 보기' }).click()
  const dialog = page.getByRole('dialog', { name: '11월 월간 대회 · 내 성과' })
  await expect(dialog).toContainText('최종 결과'); await expect(dialog).toContainText('42위')
  await expect(dialog.getByTitle('100012345.678901')).toHaveText('100,012,346 KRW')
  await expect(dialog.getByTitle('12345.678901', { exact: true })).toHaveText('12,346 KRW')
  await expect(dialog).not.toContainText('99%')
  await page.screenshot({ path: '/tmp/orne-arena-performance.png' })
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0)
})

test('missing performance never becomes zero and failed refresh clears previous private values', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  let mode = 'partial'
  await page.route(`https://api.orne.test/api/v1/me/competitions/${contestId}/leaderboard?**`, route => route.fulfill(mode === 'error' ? { status: 503, json: { code: 'UNAVAILABLE' } } : { json: { items: [], mine: { participantId: 'p-1', rank: null, equityKrw: mode === 'partial' ? '100012345' : null, totalPnl: mode === 'partial' ? '12345' : null, returnPercent: mode === 'partial' ? '0.012345' : null, valuationStatus: mode === 'partial' ? 'available' : 'unavailable' }, status: mode === 'partial' ? 'partial' : 'pending_settlement', provisional: true, evaluatedAt: '2026-11-06T00:00:00Z', eligibleCount: 80, evaluatedCount: mode === 'partial' ? 79 : 0 } }))
  await page.goto('/me'); await page.getByRole('button', { name: '성과 보기' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('다른 참가자의 평가가 완료되면 전체 순위를 확인할 수 있어요.')
  await expect(dialog).toContainText('100,012,345 KRW')
  mode = 'error'; await dialog.getByRole('button', { name: '성과 새로고침' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible(); await expect(dialog).not.toContainText('100,012,345')
  mode = 'pending'; await dialog.getByRole('button', { name: '다시 확인' }).click()
  await expect(dialog).toContainText('종료 정산 중이에요.')
  await expect(dialog.getByText('— KRW', { exact: true })).toHaveCount(2)
  await expect(dialog).not.toContainText('0 KRW')
})

test('completed monthly history uses server filtering, sorting and pagination with exact final values', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page, { joined: true })
  const queries: URLSearchParams[] = []
  const item = (name: string, id: string, profit: string) => ({ competitionId: id, name, timeZone: 'Asia/Seoul', startsAt: '2026-09-01T00:00:00+09:00', endedAt: '2026-10-01T00:00:00+09:00', initialCapital: '100000000', finalCash: '123456789.123456789', totalPnl: '23456789.123456789', returnPercent: profit, rank: 42, participantCount: 80, evaluatedAt: '2026-10-01T00:00:00+09:00', resultStatus: 'available', reason: null })
  await page.route('https://api.orne.test/api/v1/me/competition-results?**', route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    const q = new URL(route.request().url()).searchParams; queries.push(q)
    return route.fulfill({ json: { items: q.get('month') ? [item('8월 월간 대회', 'aug', '23.456789123456789')] : q.get('after') === 'aug' ? [item('7월 월간 대회', 'jul', '0')] : [item('9월 월간 대회', 'sep', '-1.25'), item('8월 월간 대회', 'aug', '23.456789123456789')], nextCursor: !q.get('month') && !q.get('after') ? 'aug' : null } })
  })
  await page.goto('/me')
  const history = page.getByRole('region', { name: '지난 대회 기록' })
  await expect(history.getByTitle('123456789.123456789')).toHaveCount(2)
  await expect(history).not.toContainText('최대 낙폭')
  await history.getByRole('button', { name: '성과 비교', exact: true }).click()
  await expect(history.getByLabel('현재 페이지 월별 성과 비교')).toContainText('-1.25%')
  await expect(history.getByLabel('현재 페이지 월별 성과 비교')).toContainText('+23.46%')
  await page.screenshot({ path: '/tmp/orne-monthly-history.png', fullPage: true })
  await history.getByRole('button', { name: '다음', exact: true }).click()
  await expect(history).toContainText('7월 월간 대회'); expect(queries.at(-1)?.get('after')).toBe('aug')
  await history.getByLabel('기록 정렬').selectOption('return')
  await expect.poll(() => queries.at(-1)?.get('sort')).toBe('return')
  expect(queries.at(-1)?.get('after')).toBeNull()
  await history.getByLabel('대회 시작 월', { exact: true }).fill('2026-08')
  await expect.poll(() => queries.at(-1)?.get('month')).toBe('2026-08')
  await expect(history).not.toContainText('9월 월간 대회')
  await history.getByRole('button', { name: '8월 월간 대회 +23.46% 결과 보기' }).click()
  await expect(page.getByRole('dialog', { name: '8월 월간 대회 · 내 성과' })).toBeVisible()
})

test('history clears failed reads and distinguishes failed settlement evidence from empty history', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page)
  let state = 'available'
  await page.route('https://api.orne.test/api/v1/me/competition-results?**', route => route.fulfill(state === 'error' ? { status: 409, json: { code: 'FINAL_RESULT_UNAVAILABLE' } } : { json: { items: state === 'empty' ? [] : [{ competitionId: 'past', name: '정산 기록', startsAt: '2026-09-01T00:00:00+09:00', endedAt: '2026-10-01T00:00:00+09:00', timeZone: 'Asia/Seoul', finalCash: '123456789.12', returnPercent: '23.45678912', rank: 1, participantCount: 2 }], nextCursor: null } }))
  await page.goto('/me'); const history = page.getByRole('region', { name: '지난 대회 기록' })
  await expect(history).toContainText('정산 기록')
  await expect(history).toContainText('123,456,789 KRW')
  await history.getByRole('button', { name: '성과 비교', exact: true }).click()
  await expect(history.locator('.performance-track i')).toHaveCount(1)
  state = 'error'; await history.getByRole('button', { name: '기록 새로고침' }).click()
  await expect(history.getByRole('alert')).toContainText('최종 정산 기록을 확인 중이에요.'); await expect(history.locator('.performance-row')).toHaveCount(0)
  await expect(history.locator('.performance-track i')).toHaveCount(0)
  await expect(history).not.toContainText('0 KRW')
  state = 'empty'; await history.getByRole('button', { name: '기록 다시 확인' }).click()
  await expect(history.getByRole('heading', { name: '아직 종료된 대회 기록이 없어요' })).toBeVisible()
})

test('participant row opens one private dialog and retains keyboard button access', async ({ page }) => {
  await arenaSession(page); await arenaFixture(page)
  let requests = 0
  await page.route(`https://api.orne.test/api/v1/competitions/${contestId}/participants/p2/investments`, route => {
    requests++
    return route.fulfill({ json: { visibility: 'private', names: ['숨겨진 종목'] } })
  })
  await page.goto('/arena')
  const row = page.locator('.leaderboard tbody tr')
  await expect(row).toBeVisible()
  await row.locator('td').nth(1).evaluate(cell => { const range = document.createRange(); range.selectNodeContents(cell); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range) })
  await row.locator('td').nth(1).dispatchEvent('click')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(requests).toBe(0)
  await page.evaluate(() => window.getSelection()?.removeAllRanges())
  await row.locator('td').first().click()
  const dialog = page.getByRole('dialog', { name: '느린복리 보유 종목' })
  await expect(dialog).toContainText('보유 종목을 공개하지 않은 참가자예요.')
  await expect(dialog).not.toContainText('숨겨진 종목')
  await expect(dialog).toHaveCount(1)
  expect(requests).toBeGreaterThan(0)
  const beforeReopen = requests
  await page.keyboard.press('Escape')
  const button = page.getByRole('button', { name: '느린복리 보유 종목 보기' })
  await expect(button).toBeFocused()
  await button.press('Enter')
  await expect(dialog).toContainText('보유 종목을 공개하지 않은 참가자예요.')
  expect(requests).toBeGreaterThan(beforeReopen)
})

test('Arena shows buying power and equity independently', async ({ page }) => {
  await page.clock.install()
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  let priced = true, equity = '100020000'
  await page.route(`**/me/competitions/${contestId}/leaderboard?limit=1`, route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: {
      items: [{ rank: 1, returnPercent: '77' }], status: priced ? 'available' : 'partial',
      mine: { participantId: 'p-1', rank: priced ? 8 : null, returnPercent: priced ? '3.08' : null, valuationStatus: priced ? 'available' : 'unavailable' },
    } })
  })
  await page.route(`**/me/competitions/${contestId}/buying-power`, route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    return route.fulfill({ json: { ...arenaBuyingPower, buyingPowerKrw: '42000', equityKrw: priced ? equity : null,
      equityStatus: priced ? 'available' : 'unavailable', equityReason: priced ? null : 'CURRENT_VALUATION_UNAVAILABLE',
      fxExpiresAt: priced ? new Date(Date.now() + 60000).toISOString() : new Date(Date.now() - 1000).toISOString() } })
  })
  await page.goto(`/arena/trade?contest=${contestId}`, { waitUntil: 'domcontentloaded' })
  const orderForm = page.getByRole('form', { name: /대회 .*주문/ }).first()
  await expect(orderForm).toContainText('42,000원')
  const metrics = page.getByRole('region', { name: '내 계좌' })
  await expect(metrics).toContainText('100,020,000원')
  await expect(metrics).toContainText('+0.02%')
  await expect(metrics).toContainText('8위')
  equity = '99999950'
  await page.clock.fastForward(15_001)
  await expect(metrics).toContainText('99,999,950원')
  await expect(metrics.getByText('0.00%', { exact: true })).toBeVisible()
  await expect(metrics).toContainText('8위')
  priced = false
  await page.clock.fastForward(15_001)
  await expect(orderForm).toContainText('환율 확인 중')
  await expect(metrics).toContainText('평가 시세 확인 중수익률—')
  await expect(metrics).toContainText('8위')
  await expect(metrics).not.toContainText('0.00%')
  await expect(orderForm).not.toContainText('42,000원')
})

test('a holding closed at the end of the contest reads as a valuation, never as a sale', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const row = { productRuleId: 'rule1', marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', code: 'SAMSUNGUSDT',
    unit: 'contract', side: 'sell', currency: 'KRW', status: 'filled', requestedQuantity: '6', filledQuantity: '6',
    remainingQuantity: '0', cancelledQuantity: '0', limitPrice: null }
  await page.route('**/spot-order-history?**', route => {
    expect(new URL(route.request().url()).searchParams.get('includeEndSettlement')).toBe('true')
    return route.fulfill({ json: { nextCursor: null, items: [
      { ...row, orderId: 'end-1', type: 'end_settlement', executionId: 'end-1', createdAt: '2026-11-30T15:00:00Z' },
      { ...row, orderId: 'sale-1', type: 'market', executionId: 'sale-1', createdAt: '2026-11-29T00:00:00Z' },
    ] } })
  })
  await page.route('**/spot-executions/*', route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)
    return route.fulfill({ json: { id, code: 'SAMSUNGUSDT', side: 'sell', quantity: '6', currency: 'KRW', unit: 'contract', price: '183451',
      grossAmount: '1100706', feeAmount: '0', cashAmount: '1100706', marketId: 'binance-samsung', bid: '183451', ask: '183500',
      executedAt: '2026-11-30T15:00:00Z', sourceAt: '2026-11-30T14:59:59Z', receivedAt: '2026-11-30T14:59:59Z',
      reportingCurrency: 'KRW', reportingRate: '1', endSettlement: id === 'end-1' } })
  })
  await page.goto('/arena/trade?contest=' + contestId)
  await page.getByRole('button', { name: '내역', exact: true }).click()
  const rows = page.getByRole('region', { name: '내역', exact: true }).locator('.activity-records > li')
  await expect(rows.nth(0)).toContainText(/종료 평가 6주.*1,100,706원/)
  await expect(rows.nth(0)).not.toContainText('매도')
  await expect(rows.nth(1)).toContainText(/매도 6주.*1,100,706원.*시장가/)
  await expect(rows.nth(1).getByRole('button', { name: /매도 체결 상세$/ })).toHaveText('체결 상세 ›')
  await rows.nth(0).getByRole('button', { name: '상세보기' }).click()
  const dialog = page.getByRole('dialog', { name: /종료 평가 상세$/ })
  await expect(dialog).toContainText('평가금액1,100,706원')
  await expect(dialog).toContainText('평가 가격183,451원')
  await expect(dialog).not.toContainText(/매도|체결|입금액|시장가/)
})

test('Arena divides its orders into pages and reads on with one opaque cursor', async ({ page }) => {
  await arenaSession(page)
  await arenaFixture(page, { joined: true })
  const queries: (string | null)[] = []
  await page.route('**/spot-order-history?**', route => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('limit')).toBe('50')
    // The instrument on the chart is named on every page.
    expect(params.getAll('productRuleId')).toEqual(['rule1'])
    const after = params.get('after')
    queries.push(after)
    const items = Array.from({ length: after ? 6 : 50 }, (_, index) => (after ? 6 : 56) - index).map(n => ({
      orderId: String(n), type: n % 2 ? 'market' : 'limit', productRuleId: 'rule1',
      marketId: 'binance-samsung', instrumentId: 'binance:SAMSUNGUSDT', code: 'SAMSUNGUSDT', unit: 'contract',
      side: 'buy', currency: 'USD', status: 'filled',
      requestedQuantity: String(n), filledQuantity: String(n),
      remainingQuantity: '0', cancelledQuantity: '0', limitPrice: n % 2 ? null : '100', createdAt: '2026-11-29T00:00:00Z',
    }))
    return route.fulfill({ json: { items, nextCursor: after ? null : 'page+2/next=' } })
  })
  await page.goto('/arena/trade?contest=' + contestId)
  await page.getByRole('button', { name: '내역', exact: true }).click()
  const pager = page.getByRole('navigation', { name: '주문 내역 페이지' })
  const rows = page.getByRole('region', { name: '내역', exact: true }).locator('.activity-records > li')
  const shown = rows.filter({ visible: true }), next = pager.getByRole('button', { name: '다음' })
  await expect(shown.first()).toContainText('56주')
  await expect(pager.getByRole('button', { name: '이전' })).toBeDisabled()
  await expect(pager.getByRole('button', { name: / 페이지$/ })).toHaveCount(5)
  await expect(pager).toContainText('…')
  await expect(rows).toHaveCount(50)
  for (let number = 2; await rows.count() === 50; number++) {
    await next.click()
    await expect(pager.locator('[aria-current=page]')).toHaveText(`${number} 페이지`)
    if (!await pager.getByText('…').count()) break
    expect(number).toBeLessThan(30)
  }
  await expect(rows).toHaveCount(56)
  while (await next.isEnabled()) await next.click()
  await expect(shown.last()).toContainText('1주')
  await expect(pager).not.toContainText('…')
  expect(await rows.evaluateAll(items => new Set(items.map(item => item.textContent)).size)).toBe(56)
  expect(queries).toEqual([null, null, 'page+2/next='])
})
