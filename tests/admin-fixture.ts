import { expect, type Page } from '@playwright/test'
import { arenaSession } from './arena-fixture'
export const adminMemberId = 'a0000000-0000-0000-0000-000000000001'
export async function adminSession(page: Page, code = 200) {
  await arenaSession(page)
  await page.route('https://api.orne.test/api/v1/admin/**', route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    if (new URL(route.request().url()).pathname.endsWith('/session')) return route.fulfill({ status: code, json: code === 200 ? { memberId: adminMemberId, role: 'operator' } : { code: code === 403 ? 'ADMIN_REQUIRED' : 'NOT_FOUND' } })
    if (new URL(route.request().url()).pathname.endsWith('/system-usage')) return route.fulfill({ json: {
      host: { status: 'unavailable', measuredAt: null, cpuUsagePercent: null, cpuWindowSeconds: null, memoryUsedBytes: null, memoryTotalBytes: null, diskAvailableBytes: null, diskTotalBytes: null },
      database: { status: 'unavailable', measuredAt: null, sizeBytes: null, previousDayMeasuredAt: null, changeSinceYesterdayBytes: null },
    } })
    if (new URL(route.request().url()).pathname.endsWith('/personal-products') && route.request().method() === 'GET') return route.fulfill({ json: { items: [], nextCursor: null } })
    return route.fulfill({ status: 500, json: { code: 'UNEXPECTED_ADMIN_REQUEST' } })
  })
}
