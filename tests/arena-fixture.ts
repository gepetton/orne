import { expect, type Page } from '@playwright/test'
import { publicStreamPath } from './domestic-stock-fixture'
export const contestId = 'd0000000-0000-0000-0000-000000000001'
export const arenaContest = { id: contestId, name: '11월 월간 대회', status: 'running', startsAt: '2026-11-01T00:00:00+09:00', endsAt: '2026-12-01T00:00:00+09:00', timeZone: 'Asia/Seoul', registrationOpen: true, initialCapital: '100000000', initialCurrency: 'KRW', reportingCurrency: 'KRW', tradingEnabled: true, tradingTimePolicy: 'continuous' }
export const arenaAccount = { currency: 'KRW', initialCapital: '100000000', competitionId: contestId, participantId: 'p-1', participantStatus: 'funded', tradingEnabled: true, publicNickname: '서현', balances: [{ currency: 'KRW', availableCash: '100000000', reservedCash: '0', totalCash: '100000000', isolatedMargin: '0' }] }
export const arenaBuyingPower = { competitionId: contestId, reportingCurrency: 'KRW', evaluatedAt: '2026-11-28T00:00:00Z', availableKrw: '100000000', availableUsd: '0', convertedUsdKrw: '0', buyingPowerKrw: '100000000', buyingPowerStatus: 'available', buyingPowerReason: null, fxQuoteId: null, fxSourceAt: null, fxExpiresAt: null, equityKrw: '100000000', equityStatus: 'available', equityReason: null }
export const arenaProduct = { executionInstrumentId: 'hyperliquid:xyz:SMSN', id: 'rule1', code: 'SAMSUNGUSDT', marketId: 'binance-samsung', assetId: 'samsung', instrumentId: 'binance:SAMSUNGUSDT', unit: 'contract', currency: 'USDT', quantityStep: '0.001', maxQuantity: '100', executionFeeRate: '0.0002', maxLeverage: 3, configurationComplete: true, tradingEnabled: true }
export async function arenaFixture(page: Page, options: { empty?: boolean; joined?: boolean; lost?: boolean; nickname?: string | null; readFailure?: boolean; friendsFallback?: boolean } = {}) {
  let joined = !!options.joined, joins = 0, lost = !!options.lost, visibility = false, visibilityWrites = 0, failVisibility = false, readFailure = !!options.readFailure
  const requested: string[] = []
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const request = route.request(), u = new URL(request.url()), path = u.pathname.replace('/api/v1', ''), method = request.method()
    if (!path.startsWith('/competitions') && !path.startsWith('/me/competitions')) return route.fallback()
    requested.push(path)
    if (path.startsWith('/me/') || method === 'POST') expect(request.headers().authorization).toMatch(/^Bearer /)
    if (path === '/competitions/current') return route.fulfill(readFailure ? { status: 503, json: { code: 'UNAVAILABLE' } } : { json: { competition: options.empty ? null : arenaContest } })
    if (path === '/competitions') return route.fulfill({ json: { items: options.empty ? [] : [arenaContest], nextCursor: null } })
    if (path === '/me/competitions') return route.fulfill({ json: { items: joined ? [{ ...arenaContest, participantId: 'p-1', participantStatus: 'funded' }] : [], nextCursor: null } })
    if (path === `/competitions/${contestId}`) return route.fulfill({ json: arenaContest })
    if (path.endsWith('/join')) { joins++; expect(request.postDataJSON()).toEqual({ nicknamePublicConsent: true }); joined = true; if (lost) { lost = false; return route.abort('failed') } return route.fulfill({ json: arenaAccount }) }
    if (path.endsWith('/account')) return route.fulfill(joined ? { json: arenaAccount } : { status: 404, json: { code: 'NOT_FOUND' } })
    if (path.endsWith('/buying-power')) return route.fulfill(joined ? { json: arenaBuyingPower } : { status: 404, json: { code: 'NOT_FOUND' } })
    if (path.endsWith('/investment-visibility')) {
      if (method === 'PUT') { visibilityWrites++; expect(Object.keys(request.postDataJSON())).toEqual(['holdingsPublic']); if (failVisibility) return route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }); visibility = request.postDataJSON().holdingsPublic }
      return route.fulfill({ json: { holdingsPublic: visibility } })
    }
    if (path.endsWith('/spot-products') || path.endsWith('/leverage-products')) return route.fulfill({ json: { items: [arenaProduct], nextCursor: null } })
    if (path.endsWith('/spot-positions/rule1')) return route.fulfill({ json: { ...arenaProduct, productRuleId: 'rule1', quantity: '0', reservedQuantity: '0', availableQuantity: '0' } })
    if (['/spot-limit-orders', '/leverage-limit-orders', '/spot-exit-orders', '/leverage-exit-orders'].some(s => path.endsWith(s))) return route.fulfill({ json: [] })
    if (['/spot-positions', '/spot-orders', '/spot-executions', '/conversions', '/leverage-orders', '/leverage-positions', '/leverage-entries'].some(s => path.endsWith(s))) return route.fulfill({ json: { items: [], nextCursor: null } })
    if (path.endsWith('/friends-leaderboard') && options.friendsFallback) return route.fallback()
    if (path.endsWith('/leaderboard') || path.endsWith('/friends-leaderboard')) {
      const second = u.searchParams.get('offset') === '10'
      const items = [{ participantId: 'p2', memberId: 'friend2', equityKrw: second ? null : '111234567.4', kind: 'human', rank: second ? null : 42, returnPercent: second ? null : '12.34', valuationStatus: second ? 'unavailable' : 'available', nickname: second ? '평가중인사람' : '느린복리' }]
      return route.fulfill({ json: { items, mine: joined && path.startsWith('/me/') ? { ...items[0], participantId: 'p1', equityKrw: null, returnPercent: null, rank: null, totalPnl: null, valuationStatus: 'unavailable' } : null, eligibleCount: 80, evaluatedCount: 79, status: 'partial', provisional: true, evaluatedAt: '2026-11-06T00:00:00Z', nextOffset: second ? null : 10 } })
    }
    if (path === '/me/competition-results') return route.fulfill({ json: { items: [], nextCursor: null } })
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } })
  })
  return { joins: () => joins, visibilityWrites: () => visibilityWrites, failVisibility: (v: boolean) => { failVisibility = v }, setReadFailure: (v: boolean) => { readFailure = v }, requested }
}
export async function arenaSession(page: Page) {
  const id = 'a0000000-0000-0000-0000-000000000001', exp = Math.floor(Date.now() / 1000) + 3600
  const token = `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, exp, aud: 'authenticated' })).toString('base64url')}.test`
  const member = { id, createdAt: '2026-10-29T00:00:00Z', lastLoginAt: '2026-10-29T00:00:00Z' }
  const session = { access_token: token, refresh_token: 'test-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user: { id, aud: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {}, created_at: member.createdAt } }
  await page.addInitScript(s => localStorage.setItem('orne:auth:v1', JSON.stringify(s)), session)
  await page.route('https://api.orne.test/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === publicStreamPath) return route.fallback()
    if (path.includes('/instruments/')) return route.fulfill({ status: 503, json: { code: 'QUOTE_UNAVAILABLE' } })
    if (path.includes('/auth/')) return route.fulfill({ json: { member, provider: 'google' } })
    if (path.endsWith('/me/profile')) return route.fulfill({ json: { nickname: '서현' } })
    if (path.endsWith('/me/friends-summary')) return route.fulfill({ json: { friends: 0, incoming: 0, outgoing: 0, blocked: 0 } })
    return route.fulfill({ json: { items: [], nextCursor: null } })
  })
}
