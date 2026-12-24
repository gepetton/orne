import { requiredFixture } from './required-fixture'
import { test, expect, type Page } from '@playwright/test'
import { adminSession as session } from './admin-fixture'
import type { SystemUsage } from '../src/features/admin/AdminSystemUsage'
const memberId = 'a0000000-0000-0000-0000-000000000001'
const asset = { entity: 'asset', id: 'btc', version: 4, data: { symbol: 'BTC', name_en: 'Bitcoin', name_ko: '비트코인', category: 'crypto', enabled: true } }
test('unauthenticated admin redirects to login and preserves the admin destination', async ({ page }) => {
  let calls = 0
  await page.route('https://api.orne.test/api/v1/**', route => { calls++; return route.fulfill({ json: {} }) })
  await page.route('https://auth.orne.test/**', route => route.fulfill({ contentType: 'text/html', body: 'OAuth fixture' }))
  await page.goto('/admin/catalog'); await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('관리자 화면 미리보기')).toHaveCount(0)
  await page.getByRole('button', { name: 'Google로 로그인' }).click()
  await page.waitForURL('https://auth.orne.test/**')
  await page.goto('/login')
  expect(await page.evaluate(() => sessionStorage.getItem('orne:auth:return'))).toBe('/admin/catalog')
  expect(calls).toBe(0)
})
for (const status of [403, 404]) test(`admin ${status} never falls back to demo data`, async ({ page }) => {
  await session(page, status); await page.goto('/admin')
  await expect(page.getByRole('alert')).toContainText(status === 403 ? '관리자 권한이 없습니다' : '관리자 API가 비활성')
  await expect(page.getByRole('navigation', { name: '관리자 메뉴' })).toHaveCount(0)
  await expect(page.getByText('운영자 예시')).toHaveCount(0)
})
test('registry server pagination/search and lost mutation replay after reload preserve version and command', async ({ page }) => {
  await session(page)
  const reads: URL[] = [], writes: Record<string, unknown>[] = []
  await page.route('https://api.orne.test/api/v1/admin/registries/asset**', route => {
    const r = route.request(), u = new URL(r.url())
    if (r.method() === 'POST') { writes.push(r.postDataJSON()); if (writes.length === 1) return route.abort('failed'); return route.fulfill({ json: { ...asset, version: 5 } }) }
    reads.push(u)
    return route.fulfill({ json: { items: [u.searchParams.has('after') ? { ...asset, id: 'eth', data: { ...asset.data, name_ko: '이더리움' } } : asset], nextCursor: u.searchParams.has('after') || u.searchParams.get('query') ? null : 'btc' } })
  })
  await page.goto('/admin/catalog'); await expect(page.getByRole('cell', { name: '비트코인 btc' })).toBeVisible()
  await page.getByRole('button', { name: '다음 페이지', disabled: false }).click(); await expect(page.getByRole('cell', { name: '이더리움 eth', exact: true })).toBeVisible()
  expect(reads.at(-1)?.searchParams.get('after')).toBe('btc')
  await page.getByRole('searchbox').fill('BTC'); await page.getByRole('button', { name: '검색', exact: true }).click()
  await expect(page.getByRole('cell', { name: '비트코인 btc', exact: true })).toBeVisible()
  expect(reads.at(-1)?.searchParams.get('query')).toBe('BTC'); expect(reads.at(-1)?.searchParams.has('after')).toBe(false)
  await page.getByRole('button', { name: '수정', exact: true }).click()
  await page.getByLabel('한국어 이름').fill('비트코인 수정')
  await page.getByRole('button', { name: '변경 내용 확인' }).click()
  expect(writes).toHaveLength(0)
  await page.getByLabel('처리 사유').fill('이름 정정')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('alert')).toContainText('응답을 확인하지 못했습니다')
  expect(writes[0]).toMatchObject({ id: 'btc', expectedVersion: 4, action: 'update', data: { ...asset.data, name_ko: '비트코인 수정' }, reason: '이름 정정' })
  await page.reload(); await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(writes).toHaveLength(2); expect(writes[1]).toEqual(writes[0])
  expect(await page.evaluate(id => sessionStorage.getItem(`orne:admin:pending:${id}`), memberId)).toBeNull()
  await page.screenshot({ path: '/tmp/orne-admin-catalog.png', fullPage: false })
})
test('version conflict requires fresh review, never reports a local save', async ({ page }) => {
  await session(page); let version = 4, writes = 0
  await page.route('https://api.orne.test/api/v1/admin/registries/asset**', route => {
    if (route.request().method() === 'POST') { writes++; version = 5; return route.fulfill({ status: 409, json: { code: 'REGISTRY_VERSION_CONFLICT' } }) }
    return route.fulfill({ json: { items: [{ ...asset, version }], nextCursor: null } })
  })
  await page.goto('/admin/catalog'); await page.getByRole('button', { name: '비활성화', exact: true }).click()
  await page.getByLabel('처리 사유').fill('정책 검토'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('alert')).toContainText('다른 작업에서 변경')
  await expect(page.getByRole('button', { name: '같은 요청으로 결과 확인' })).toBeDisabled()
  await page.getByRole('button', { name: '닫고 최신 내용 확인' }).click()
  // The list no longer prints versions; a fresh review must carry the reloaded version.
  await page.getByRole('button', { name: '비활성화', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('확인한 버전5'); expect(writes).toBe(1)
})
test('usage budget update sends only editable fields as numbers and booleans', async ({ page }) => {
  await session(page); let body: Record<string, unknown> | undefined
  const data = { provider: 'binance', scope: 'market', period: 'minute', unit: 'weight', limit_value: 1200, warning_percent: 80, enforce: true, enabled: true, basis: 'operator_configured', created_at: '2026-11-01T00:00:00Z' }
  await page.route('https://api.orne.test/api/v1/admin/registries/**', route => {
    if (route.request().method() === 'POST') { body = route.request().postDataJSON(); return route.fulfill({ json: { entity: 'usage-budget', id: 'budget1', version: 3, data } }) }
    const items = route.request().url().includes('usage-budget') ? [{ entity: 'usage-budget', id: 'budget1', version: 2, data }] : []
    return route.fulfill({ json: { items, nextCursor: null } })
  })
  await page.route('https://api.orne.test/api/v1/admin/ingestion-jobs**', route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.goto('/admin/sources'); await page.getByRole('button', { name: '호출 예산', exact: true }).click()
  await page.getByRole('button', { name: '수정', exact: true }).click(); await page.getByLabel('요청 한도', { exact: true }).fill('1000')
  await page.getByRole('button', { name: '변경 내용 확인' }).click(); await page.getByLabel('처리 사유').fill('운영 예산 조정'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(body?.data).toEqual({ provider: 'binance', scope: 'market', period: 'minute', unit: 'weight', limit_value: 1000, warning_percent: 80, enforce: true, enabled: true })
})
test('unknown request weight is not zero remaining quota and alert uses a confirmed command', async ({ page }) => {
  await session(page); const writes: unknown[] = []
  await page.route('https://api.orne.test/api/v1/admin/request-usage**', route => route.fulfill({ json: { month: '2026-11', attempts: 7, firstRecordedAttempt: null, days: [{ provider: 'binance', scope: 'market', day: '2026-11-06', attempts: 7, httpSuccess: 5, httpErrors: 1, rateLimited: 1, timeouts: 1, unresolved: 0, knownRequestWeight: null, unknownWeightAttempts: 7, latestReportedIpWeight1m: null, reportedAt: null }] } }))
  await page.route('https://api.orne.test/api/v1/admin/request-budgets/status**', route => route.fulfill({ json: { items: [{ budget: { id: 'b1', provider: 'binance', scope: 'market', period: 'minute', unit: 'weight', limit: 1200, enforce: false }, used: null, remaining: null, thresholdReached: false, exhausted: false }], nextCursor: null } }))
  await page.route('https://api.orne.test/api/v1/admin/usage-alerts**', route => {
    if (route.request().method() === 'POST') { writes.push(route.request().postDataJSON()); return route.fulfill({ json: {} }) }
    return route.fulfill({ json: { items: [{ id: 'alert1', budgetId: 'b1', kind: 'threshold', used: null, limit: 1200, createdAt: '2026-11-06T00:00:00Z', acknowledgedAt: writes.length ? '2026-11-06T01:00:00Z' : null }], nextCursor: null } })
  })
  await page.goto('/admin/usage'); await expect(page.getByText('계산 불가', { exact: true })).toBeVisible()
  await expect(page.getByText('가중치 미확인', { exact: true })).toBeVisible()
  await expect(page.getByText(/제공처 계정의 전체 사용량이나 실제 잔여 쿼터가 아닙니다/)).toBeVisible()
  await page.getByRole('button', { name: '확인 기록' }).click(); expect(writes).toHaveLength(0)
  await page.getByLabel('처리 사유').fill('사용량 확인'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0); expect(writes[0]).toMatchObject({ alertId: 'alert1', reason: '사용량 확인' })
  await page.screenshot({ path: '/tmp/orne-admin-usage.png', fullPage: false })
})
test('ingestion enqueue remains pending instead of claiming collection success', async ({ page }) => {
  await session(page); let calls = 0
  await page.route('https://api.orne.test/api/v1/admin/registries/policy**', route => route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.route('https://api.orne.test/api/v1/admin/ingestion-jobs**', route => {
    if (route.request().method() === 'POST') { calls++; expect(route.request().postDataJSON()).toMatchObject({ provider: 'binance', reason: '수집 확인' }); return route.fulfill({ json: { id: 'job1', status: 'pending' } }) }
    return route.fulfill({ json: { items: calls ? [{ id: 'job1', provider: 'binance', status: 'pending', attempts: 0, requestedAt: '2026-11-06T00:00:00Z', finishedAt: null, errorCode: null }] : [], nextCursor: null } })
  })
  await page.goto('/admin/sources'); await page.getByRole('button', { name: '수집 요청', exact: true }).click()
  await page.getByLabel('처리 사유').fill('수집 확인'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('cell', { name: '대기', exact: true })).toBeVisible(); expect(calls).toBe(1)
  await expect(page.getByText('재시도 성공 화면 예시')).toHaveCount(0)
})
test('monthly draft uses explicit capital and does not publish or start', async ({ page }) => {
  await session(page); const writes: Record<string, unknown>[] = []
  await page.route('https://api.orne.test/api/v1/admin/competitions**', route => {
    if (route.request().method() === 'POST') { writes.push(route.request().postDataJSON()); return route.fulfill({ json: { id: 'c1', status: 'draft' } }) }
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
  await page.goto('/admin/competitions'); await page.getByRole('button', { name: '초안 생성', exact: true }).click()
  await page.getByLabel('대회 월').fill('2026-12'); await page.getByLabel('원화 시작금').fill('100000000')
  await page.getByRole('button', { name: '변경 내용 확인' }).click(); await page.getByLabel('처리 사유').fill('월간 운영 준비')
  await page.getByRole('button', { name: '확인하고 적용' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(writes).toHaveLength(1); expect(writes[0]).toMatchObject({ action: 'create-monthly', competitionId: null, expectedVersion: null, data: { month: '2026-12', initialCapital: '100000000' } })
})
test('monthly draft with another starting capital explains the 100 million won rule in Korean', async ({ page }) => {
  await session(page)
  await page.route('https://api.orne.test/api/v1/admin/competitions**', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 400, json: { code: 'MONTHLY_INITIAL_CAPITAL_MUST_BE_100M_KRW' } }) : route.fulfill({ json: { items: [], nextCursor: null } }))
  await page.goto('/admin/competitions'); await page.getByRole('button', { name: '초안 생성', exact: true }).click()
  await page.getByLabel('대회 월').fill('2026-12'); await page.getByLabel('원화 시작금').fill('50000000')
  await page.getByRole('button', { name: '변경 내용 확인' }).click(); await page.getByLabel('처리 사유').fill('월간 운영 준비')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByText(/월간 대회 시작금은 1억 원\(100000000\)으로만 만들 수 있습니다/)).toBeVisible()
})
for (const ratio of ['12345678901234567890.123456789012345678', null]) test(`contract editing preserves exact ratio or unknown ${ratio === null ? 'null' : 'decimal'}`, async ({ page }) => {
  await session(page)
  const exact = ratio
  const data = { asset_id: 'btc', kind: 'perpetual', namespace: 'binance-usdm', full_coin_id: 'BTCUSDT', quote_currency: 'USDT', unit: 'contract', unit_status: 'verified', share_equivalent: exact, unit_evidence_url: 'https://example.test/unit', unit_checked_on: '2026-11-01', enabled: true }
  let saved: Record<string, unknown> | undefined
  await page.route('https://api.orne.test/api/v1/admin/registries/**', route => {
    if (route.request().method() === 'POST') { saved = route.request().postDataJSON(); return route.fulfill({ json: {} }) }
    return route.fulfill({ json: { items: route.request().url().includes('instrument') ? [{ entity: 'instrument', id: 'binance:BTCUSDT', version: 2, data }] : [], nextCursor: null } })
  })
  await page.goto('/admin/catalog'); await page.getByRole('button', { name: '계약', exact: true }).click()
  await page.getByRole('button', { name: '수정', exact: true }).click()
  await expect(page.getByLabel('주식 환산 배수 (선택)')).toHaveValue(exact ?? '')
  await expect(page.getByRole('dialog')).toContainText('거래를 활성화하려고 임의로 1을 입력하지 마세요.')
  await page.getByRole('button', { name: '변경 내용 확인' }).click(); await page.getByLabel('처리 사유').fill('단위 확인')
  await page.screenshot({ path: '/tmp/orne-admin-review.png', fullPage: false })
  await page.getByRole('button', { name: '확인하고 적용' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(saved?.data).toEqual(data)
})
test('overview identifies current process workers separately from stored remote stream evidence', async ({ page }) => {
  await session(page)
  await page.route('https://api.orne.test/api/v1/admin/maintenance', route => route.fulfill({ json: { maintenance: true, version: 1, updatedAt: '2026-11-06T00:00:00Z' } }))
  await page.route('https://api.orne.test/api/v1/admin/overview', route => route.fulfill({ json: Object.fromEntries(['member', 'asset', 'instrument', 'venue_market', 'macro_series', 'bot'].map(k => [k, { total: 26, active: 25 }])) }))
  await page.route('https://api.orne.test/api/v1/admin/worker-status', route => route.fulfill({ json: { localSchedulers: { scope: 'current_process_since_start', observedAt: '2026-11-06T00:00:00Z', items: [{ id: 'spot-limit', enabled: false, state: 'disabled', completedTicks: 0, failedTicks: 0, degradedTicks: 0, attentionRequired: false, lastSuccessAt: null }] }, pendingWork: { openLimitOrders: 3, watchingOrders: 7 }, ingestion: { items: [] }, stream: { current: { state: 'connected', expired: false, updatedAt: '2026-11-06T00:00:00Z', lastError: null } } } }))
  await page.goto('/admin'); await expect(page.getByRole('heading', { name: '운영 현황' })).toBeVisible()
  await expect(page.getByText(/다른 수집 프로세스의 생존 여부를 나타내지 않습니다/)).toBeVisible()
  await expect(page.getByRole('cell', { name: '비활성', exact: true })).toBeVisible()
  await expect(page.locator('.admin-pending-work > div').filter({ hasText: '감시 중인 예약 주문' })).toContainText('7건')
  await page.screenshot({ path: '/tmp/orne-admin-overview.png', fullPage: false })
})
test('system usage distinguishes zero, stale and unavailable values and polls only while visible', async ({ page }) => {
  await session(page)
  await page.clock.install()
  const gib = 1024 ** 3
  const measuredAt = '2026-11-20T14:56:00Z'
  const previousDayMeasuredAt = '2026-11-20T14:55:00Z'
  let requests = 0
  let failed = false
  let sample: SystemUsage = {
    host: { status: 'available', measuredAt, cpuUsagePercent: 0, cpuWindowSeconds: 60, memoryUsedBytes: 2 * gib, memoryTotalBytes: 6 * gib, diskAvailableBytes: 175 * gib, diskTotalBytes: 193 * gib },
    database: { status: 'stale', measuredAt: '2026-11-20T15:01:00Z', sizeBytes: 2 * gib, changeSinceYesterdayBytes: -2 * 1024 ** 2, previousDayMeasuredAt },
  }
  await page.route('https://api.orne.test/api/v1/admin/system-usage', route => {
    expect(route.request().method()).toBe('GET')
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    requests += 1
    return route.fulfill(failed ? { status: 503, json: { code: 'SYSTEM_USAGE_UNAVAILABLE' } } : { json: sample })
  })
  await page.goto('/admin')
  const usage = page.getByRole('region', { name: '서버 자원' })
  await expect(usage).toContainText('0%')
  await expect(usage).toContainText('60초 평균')
  await expect(usage).toContainText('2 / 6 GiB')
  await expect(usage).toContainText('175 / 193 GiB')
  await expect(usage).toContainText('전일 대비 −2 MiB')
  await expect(usage).toContainText('갱신 지연')
  await expect(usage.locator('time')).toHaveCount(2)

  const setVisibility = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await setVisibility(true)
  const beforeHidden = requests
  await page.clock.fastForward(120_000)
  expect(requests).toBe(beforeHidden)

  sample = {
    host: { status: 'unavailable', measuredAt: null, cpuUsagePercent: null, cpuWindowSeconds: null, memoryUsedBytes: null, memoryTotalBytes: null, diskAvailableBytes: null, diskTotalBytes: null },
    database: { ...sample.database, status: 'available', changeSinceYesterdayBytes: 0 },
  }
  await setVisibility(false)
  await expect(usage).toContainText('미수집')
  await expect(usage.getByText('—', { exact: true })).toHaveCount(3)
  await expect(usage).toContainText('전일 대비 0 B')
  expect(requests).toBe(beforeHidden + 1)

  failed = true
  await page.clock.fastForward(61_000)
  await expect(usage.getByRole('alert')).toContainText('SYSTEM_USAGE_UNAVAILABLE')
  await expect(usage.getByText('전일 대비 0 B')).toHaveCount(0)
  expect(requests).toBe(beforeHidden + 2)

  failed = false
  sample = { ...sample, database: { ...sample.database, previousDayMeasuredAt: null, changeSinceYesterdayBytes: null } }
  await page.getByRole('button', { name: '현황 새로고침' }).click()
  await expect(usage).toContainText('전일 대비 —')
  expect(requests).toBe(beforeHidden + 3)
  await page.getByRole('link', { name: '회원', exact: true }).click()
  await expect(usage).toHaveCount(0)
  await page.clock.fastForward(120_000)
  expect(requests).toBe(beforeHidden + 3)
})
test('registration state exposes explicit start and terminal competitions expose no lifecycle mutation', async ({ page }) => {
  await session(page); const writes: Record<string, unknown>[] = []
  const contest = { id: 'c1', name: '등록 대회', status: 'registration', startsAt: '2026-11-01T00:00:00+09:00', endsAt: '2026-12-01T00:00:00+09:00', timeZone: 'Asia/Seoul', initialCapital: '100000000', version: 3 }
  await page.route('https://api.orne.test/api/v1/admin/competitions**', route => {
    if (route.request().method() === 'POST') { writes.push(route.request().postDataJSON()); return route.fulfill({ json: { ...contest, status: 'running', version: 4 } }) }
    return route.fulfill({ json: { items: [{ ...contest, status: writes.length ? 'finished' : 'registration', version: writes.length ? 5 : 3 }], nextCursor: null } })
  })
  await page.goto('/admin/competitions'); await page.getByRole('button', { name: '시작', exact: true }).click()
  expect(writes).toHaveLength(0); await page.getByLabel('처리 사유').fill('운영 시작 확인')
  await page.getByRole('button', { name: '확인하고 적용' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(writes[0]).toMatchObject({ action: 'start', competitionId: 'c1', expectedVersion: 3, data: {} })
  await expect(page.getByRole('button', { name: '시작', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '취소', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '종료 처리', exact: true })).toHaveCount(0)
})

const contestId = 'a0000000-0000-0000-0000-000000000010'
const draftContest = { id: contestId, name: '상품 설정 대회', status: 'draft', startsAt: '2026-12-01T00:00:00+09:00', endsAt: '2026-12-15T00:00:00+09:00', timeZone: 'Asia/Seoul', initialCapital: '10000000', version: 2 }
async function productsFixture(page: Page, options: { symbol?: string; status?: string; onWrite?: (body: Record<string, unknown>, count: number) => { status?: number; json: unknown } | 'abort' } = {}) {
  await session(page)
  const writes: Record<string, unknown>[] = [], reads: URL[] = []
  const symbol = options.symbol ?? 'BTC'
  let version = 3
  let configured: Record<string, unknown>[] = []
  const market = { entity: 'market', id: 'market-btc', version: 0, data: { instrument_id: 'instrument-btc', role: 'instrument_price', enabled: true, upstream_symbol: `${symbol}USDT`, quote_currency: 'USDT', provider: 'binance' } }
  await page.route('https://api.orne.test/api/v1/admin/registries/**', route => {
    const u = new URL(route.request().url()); reads.push(u)
    if (u.pathname.endsWith('/market/record')) return route.fulfill({ json: market })
    if (u.pathname.endsWith('/instrument/record')) return route.fulfill({ json: { entity: 'instrument', id: 'instrument-btc', version: 0, data: { asset_id: 'asset-btc', enabled: true, unit_status: 'verified', unit: 'token', quote_currency: 'USDT' } } })
    if (u.pathname.endsWith('/asset/record')) return route.fulfill({ json: { entity: 'asset', id: 'asset-btc', version: 0, data: { symbol, name_ko: symbol, enabled: true } } })
    if (u.pathname.endsWith('/market')) return route.fulfill({ json: u.searchParams.has('after') || u.searchParams.get('query') ? { items: [market], nextCursor: null } : { items: [{ ...market, id: 'fx-only', data: { ...market.data, role: 'krw_conversion', instrument_id: null, upstream_symbol: 'KRW-USDT' } }], nextCursor: 'fx-only' } })
    return route.fulfill({ status: 500, json: { code: 'UNEXPECTED_RECORD' } })
  })
  await page.route('https://api.orne.test/api/v1/admin/competitions**', route => {
    const r = route.request(), u = new URL(r.url())
    const contest = { ...draftContest, status: options.status ?? 'draft' }
    if (r.method() === 'POST') {
      writes.push(r.postDataJSON()); const response = options.onWrite?.(requiredFixture(writes.at(-1)), writes.length)
      if (response === 'abort') return route.abort('failed')
      version++
      if (!response?.status || response.status < 400) configured = (writes.at(-1)?.data as { products?: Record<string, unknown>[] })?.products ?? []
      return route.fulfill(response ?? { json: { ...contest, version } })
    }
    if (u.pathname.endsWith('/spot-products')) return route.fulfill({ json: { items: [...configured.map((p, i) => ({ ...p, id: `saved-${i}` })), { id: 'rule1', code: 'frozen-existing', currency: 'USDT', quantityStep: '0.001', maxQuantity: '100', executionFeeRate: '0.00015' }], nextCursor: null } })
    if (u.pathname.endsWith(`/${contestId}`)) return route.fulfill({ json: { ...contest, version } })
    return route.fulfill({ json: { items: [contest], nextCursor: null } })
  })
  await page.goto('/admin/competitions'); await page.getByRole('button', { name: '거래 상품', exact: true }).click()
  await expect(page.getByRole('heading', { name: '상품 설정 대회 거래 상품' })).toBeVisible()
  return { writes, reads }
}
async function chooseMarket(page: Page, search = false) {
  await page.getByRole('button', { name: '거래 시장 선택', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '선택', exact: true })).toBeDisabled()
  if (search) { await dialog.getByRole('searchbox').fill('BTC'); await dialog.getByRole('button', { name: '검색', exact: true }).click() }
  else await dialog.getByRole('button', { name: '다음 페이지' }).click()
  await dialog.getByRole('button', { name: '선택', exact: true }).click()
  await expect(page.getByRole('button', { name: '등록 목록에 추가' })).toBeEnabled()
}
async function fillProduct(page: Page, code = 'btc-ordinary') {
  for (const [label, value] of Object.entries({ '상품 코드': code, '지정가 최소 수량': '0.000000000000000002', '시장가 최소 수량': '0.000000000000000003', '시장가 최대 수량': '2.000000000000000001', '가격 단위': '0.000000000000000123', '최소 주문금액 (거래 통화)': '5.000000000000000001', '통화 소수 자릿수': '18', '최소 수량 단위': '0.000000000000000001', '주문 최대 수량': '12345678901234567890.123456789012345678', '거래 수수료율': '0.000150000000000001', '호가 유효 시간 (초)': '10' })) await page.getByLabel(label, { exact: true }).fill(value)
}
test('product batch uses fresh competition version, exact decimals and editable pre-registration rows', async ({ page }) => {
  const { writes, reads } = await productsFixture(page)
  await chooseMarket(page); await fillProduct(page)
  await page.getByRole('button', { name: '등록 목록에 추가' }).click()
  await chooseMarket(page, true); await fillProduct(page, 'btc-extra'); await page.getByRole('button', { name: '등록 목록에 추가' }).click()
  const pending = page.getByRole('region', { name: '등록 예정 상품' })
  await pending.getByRole('button', { name: '초안 수정' }).first().click()
  await page.getByLabel('상품 코드', { exact: true }).fill('btc-final'); await page.getByRole('button', { name: '초안 수정 완료' }).click()
  await expect(pending).toContainText('btc-final'); await expect(pending).not.toContainText('btc-ordinary')
  await page.getByRole('button', { name: '상품 등록 내용 확인' }).click()
  await expect(page.getByRole('dialog')).not.toContainText('[object Object]')
  await expect(page.getByRole('dialog')).toContainText('12345678901234567890.123456789012345678')
  await expect(page.getByRole('dialog')).toContainText('btc-extra')
  expect(writes).toHaveLength(0)
  await page.screenshot({ path: '/tmp/orne-admin-product-review.png' })
  await page.getByLabel('처리 사유').fill('검증한 거래 상품 일괄 등록'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ action: 'configure-spot', competitionId: contestId, expectedVersion: 3, data: { products: [
    { code: 'btc-final', minQuantity: '0.000000000000000002', marketMinQuantity: '0.000000000000000003', marketMaxQuantity: '2.000000000000000001', priceTick: '0.000000000000000123', minNotional: '5.000000000000000001', assetId: 'asset-btc', marketId: 'market-btc', currency: 'USDT', currencyScale: 18, quantityStep: '0.000000000000000001', maxQuantity: '12345678901234567890.123456789012345678', executionFeeRate: '0.000150000000000001', maxQuoteAgeSeconds: 10 },
    { code: 'btc-extra' },
  ] } })
  expect(Object.keys((writes[0].data as { products: object[] }).products[0])).toHaveLength(14)
  await expect(page.getByRole('region', { name: '등록 예정 상품' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: 'btc-final saved-0', exact: true })).toBeVisible()
  expect(reads.some(u => u.searchParams.get('after') === 'fx-only')).toBe(true)
  expect(reads.some(u => u.searchParams.get('query') === 'BTC' && !u.searchParams.has('after'))).toBe(true)
})
test('products are ordinary only and never read or offer futures rules', async ({ page }) => {
  const futures: string[] = []
  page.on('request', request => { if (/perpetual|funding|liquidation/.test(request.url())) futures.push(request.url()) })
  await productsFixture(page)
  const section = page.getByRole('region', { name: '대회 거래 상품 설정' })
  await expect(section.getByRole('table', { name: '일반매매 상품 규칙' })).toContainText('frozen-existing')
  await expect(section.getByRole('button', { name: '선물', exact: true })).toHaveCount(0)
  await expect(section).not.toContainText(/선물|펀딩|레버리지|증거금|청산/)
  expect(futures).toEqual([])
})
test('invalid quantities and duplicate draft codes are blocked before any API write', async ({ page }) => {
  const { writes } = await productsFixture(page); await chooseMarket(page); await fillProduct(page)
  await page.getByLabel('최소 수량 단위', { exact: true }).fill('0.3'); await page.getByLabel('주문 최대 수량', { exact: true }).fill('1')
  await page.getByRole('button', { name: '등록 목록에 추가' }).click(); await expect(page.getByRole('alert')).toContainText('배수여야')
  await page.getByLabel('지정가 최소 수량', { exact: true }).fill('0.3')
  await page.getByLabel('시장가 최소 수량', { exact: true }).fill('0.3')
  await page.getByLabel('시장가 최대 수량', { exact: true }).fill('1.2')
  await page.getByLabel('주문 최대 수량', { exact: true }).fill('1.2')
  await page.getByRole('button', { name: '등록 목록에 추가' }).click()
  await expect(page.getByRole('region', { name: '등록 예정 상품' })).toContainText('btc-ordinary')
  await chooseMarket(page); await fillProduct(page); await page.getByRole('button', { name: '등록 목록에 추가' }).click(); await expect(page.getByRole('alert')).toContainText('중복')
  await page.getByRole('button', { name: '제외', exact: true }).click(); await expect(page.getByRole('button', { name: '상품 등록 내용 확인' })).toHaveCount(0)
  expect(writes).toHaveLength(0)
})
test('registered and published financial terms have no edit controls', async ({ page }) => {
  const { writes } = await productsFixture(page, { status: 'registration' })
  await expect(page.getByRole('cell', { name: 'frozen-existing rule1' })).toBeVisible()
  await expect(page.getByText('상품 추가는 초안 대회에서만 가능합니다.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: '거래 시장 선택', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '수정', exact: true })).toHaveCount(0)
  expect(writes).toHaveLength(0)
})
test('product lost response replays identical batch after reload and policy failure never claims registration', async ({ page }) => {
  const { writes } = await productsFixture(page, { onWrite: (_, count) => count === 1 ? 'abort' : { status: 409, json: { code: 'POLICY_BLOCKED' } } })
  await chooseMarket(page); await fillProduct(page); await page.getByRole('button', { name: '등록 목록에 추가' }).click(); await page.getByRole('button', { name: '상품 등록 내용 확인' }).click()
  await page.getByLabel('처리 사유').fill('원천 검증 상품 등록'); await page.getByRole('button', { name: '확인하고 적용' }).click(); await expect(page.getByRole('alert')).toContainText('응답을 확인하지 못했습니다')
  await page.reload(); await expect(page.getByRole('dialog')).toContainText('btc-ordinary')
  await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click(); await expect(page.getByRole('alert')).toContainText('POLICY_BLOCKED')
  expect(writes).toHaveLength(2); expect(writes[1]).toEqual(writes[0])
  await expect(page.getByText('서버 처리 결과를 확인했습니다.', { exact: false })).toHaveCount(0)
  await page.getByRole('button', { name: '닫고 최신 내용 확인' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0)
})

const personalRuleId = 'a0000000-0000-0000-0000-000000000020'
const personalProductId = 'a0000000-0000-0000-0000-000000000021'
const personalRegistration = { sourceRuleId: personalRuleId, enabled: true, product: { id: personalProductId, code: 'btc-personal', marketId: 'market-btc', currency: 'USDT', unit: 'token', quantityStep: '0.001', maxQuantity: '12.345', feeRate: '0.00015' } }
async function personalFixture(page: Page, mode: 'success' | 'conflict' | 'existing') {
  await productsFixture(page)
  const writes: Record<string, unknown>[] = []
  await page.route(`https://api.orne.test/api/v1/admin/competitions/${contestId}/spot-products**`, route => route.fulfill({ json: { items: [{ ...personalRegistration.product, id: personalRuleId, executionFeeRate: personalRegistration.product.feeRate }], nextCursor: null } }))
  await page.route('https://api.orne.test/api/v1/admin/personal-products**', route => {
    const request = route.request(), url = new URL(request.url())
    if (request.method() === 'POST') {
      writes.push(request.postDataJSON())
      if (mode === 'conflict') return route.fulfill({ status: 409, json: { code: 'PERSONAL_PRODUCT_VERSION_CONFLICT' } })
      if (writes.length === 1) return route.abort('failed')
      return route.fulfill({ json: personalRegistration })
    }
    if (url.pathname.endsWith('/active')) {
      expect(url.searchParams.get('marketId')).toBe('market-btc')
      return route.fulfill({ json: { registration: mode === 'existing' || writes.length ? personalRegistration : null } })
    }
    return route.fulfill({ json: { items: writes.length ? [personalRegistration] : [], nextCursor: null } })
  })
  await page.reload(); await page.getByRole('button', { name: '거래 상품', exact: true }).click()
  await page.getByRole('button', { name: '개인매매에 등록' }).click()
  return writes
}
test('personal product registration reviews frozen rules and replays an uncertain request after reload', async ({ page }) => {
  const writes = await personalFixture(page, 'success')
  await expect(page.getByRole('dialog')).toContainText('0.00015')
  await expect(page.getByRole('dialog')).toContainText('12.345')
  await page.getByRole('button', { name: '등록 내용 확인', exact: true }).click()
  expect(writes).toHaveLength(0)
  await expect(page.getByRole('dialog')).toContainText('원본 일반매매 규칙 ID')
  await page.getByLabel('처리 사유').fill('검증된 규칙을 개인매매에 적용')
  await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('alert')).toContainText('응답을 확인하지 못했습니다')
  await page.reload(); await page.getByRole('button', { name: '같은 요청으로 결과 확인' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(writes).toHaveLength(2); expect(writes[1]).toEqual(writes[0])
  expect(writes[0]).toMatchObject({ action: 'install', data: { sourceRuleId: personalRuleId, expectedActiveProductId: null } })
  expect(Object.keys(writes[0])).toEqual(expect.arrayContaining(['action', 'data', 'commandId', 'reason']))
  await page.getByRole('link', { name: '종목 및 지표', exact: true }).click()
  const table = page.getByRole('table', { name: '개인 모의매매 상품 목록' })
  await expect(table).toContainText('btc-personal'); await expect(table).toContainText('활성'); await expect(table).toContainText('0.00015')
})
test('personal product registration reports a concurrent replacement and does not claim success', async ({ page }) => {
  const writes = await personalFixture(page, 'conflict')
  await page.getByRole('button', { name: '등록 내용 확인', exact: true }).click()
  await page.getByLabel('처리 사유').fill('현재 규칙 확인'); await page.getByRole('button', { name: '확인하고 적용' }).click()
  await expect(page.getByRole('alert')).toContainText('개인매매 상품이 다른 작업에서 변경')
  await expect(page.getByRole('button', { name: '같은 요청으로 결과 확인' })).toBeDisabled()
  await expect(page.getByText('서버 처리 결과를 확인했습니다.', { exact: false })).toHaveCount(0)
  expect(writes).toHaveLength(1)
  await page.getByRole('button', { name: '닫고 최신 내용 확인' }).click()
})
test('already active personal rule is visible without another write', async ({ page }) => {
  const writes = await personalFixture(page, 'existing')
  await expect(page.getByRole('dialog')).toContainText('이미 동일한 규칙')
  await expect(page.getByRole('button', { name: '등록 내용 확인', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '닫기', exact: true }).last().click()
  expect(writes).toHaveLength(0)
})
for (const width of [1440, 390]) test(`change history names stored futures and common fields in Korean at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await session(page)
  const event = { commandId: 'e1', source: 'operation', actor: 'operator', entity: 'competition', entityId: 'c1', action: 'settle', reason: '정산', createdAt: '2026-11-20T01:00:00Z', before: null,
    after: { id: 'x', competitionId: 'c1', currency: 'KRW', status: 'running', marginId: 'm1', requestedThroughComplete: true, aLongFieldNameTheScreenDoesNotKnow: 'value' } }
  await page.route('https://api.orne.test/api/v1/admin/audit**', route => route.fulfill({ json: { items: [event], nextCursor: null } }))
  await page.goto('/admin/activity'); await page.getByText('전후 보기').click()
  const changes = page.locator('.admin-audit-changes')
  await expect(changes.locator('dt')).toHaveText(['기록 ID', '대회 ID', '통화', '상태', '격리 증거금 ID', '요청 범위 완료', 'aLongFieldNameTheScreenDoesNotKnow'])
  for (const row of await changes.locator('> div').all()) {
    expect(await row.evaluate(element => { const [name] = element.children; return !!name && name.scrollWidth <= name.clientWidth })).toBe(true)
  }
})
