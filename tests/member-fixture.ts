import { expect, type Page } from '@playwright/test'
export async function memberFixtures(page: Page) {
  const nickname = '서현'
  let relationship = 'none'
  let failure = false
  let summaryFailure = false
  const peer = { memberId: 'b0000000-0000-0000-0000-000000000001', nickname: '느린복리', friendCode: 'ON-000002', requestId: 'c0000000-0000-0000-0000-000000000001' }
  const competition = { id: 'd0000000-0000-0000-0000-000000000001', name: '실제 월간 대회', status: 'running' }
  await page.route('https://api.orne.test/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1',''), method = req.method()
    if (path.startsWith('/auth/')) return route.fallback()
    // Public market requests must not be treated as authenticated member API calls.
    if (/^\/(instruments|indices|fx|macro|market-display)\//.test(path) || path === '/instruments' || path === '/site-status') {
      expect(req.headers().authorization).toBeUndefined()
      return route.fulfill({ json: { value: null, absoluteChange: null, percentChange: null, currency: 'USDT', status: 'unavailable', reasons: [], items: [], nextBefore: null } })
    }
    // The market home reads the news without a login; closed, as on a server without it.
    if (path === '/news') {
      expect(req.headers().authorization).toBeUndefined()
      return route.fulfill({ status: 503, json: {} })
    }
    expect(req.headers().authorization).toMatch(/^Bearer /)
    if (failure && method !== 'GET') return route.fulfill({ status: 503, json: { code: 'TEMPORARY_FAILURE' } })
    if (path === '/me/profile') {
      expect(method).toBe('GET')
      return route.fulfill({ json: { nickname, updatedAt: '2026-10-30T00:00:00Z' } })
    }
    if (path === '/me/friends-code') return route.fulfill({ json: { friendCode: 'ON-MYCODE' } })
    if (path === '/me/competition-results' && method === 'GET') return route.fulfill({ json: { items: [], nextCursor: null } })
    if (path === '/me/friends-summary') return route.fulfill(summaryFailure ? { status: 503, json: { code: 'TEMPORARY_FAILURE' } } : { json: { friends: relationship === 'friend' ? 1 : 0, incoming: relationship === 'incoming' ? 1 : 0, outgoing: relationship === 'outgoing' ? 1 : 0, blocked: relationship === 'blocked' ? 1 : 0 } })
    if (path === '/competitions/current') return route.fulfill({ json: { competition } })
    if (path.endsWith('/friends-leaderboard')) {
      const second = url.searchParams.get('offset') === '20'
      return route.fulfill({ json: { items: relationship === 'friend' ? [{ ...peer, participantId: peer.memberId, rank: second ? null : 42, returnPercent: second ? null : '12.34', valuationStatus: second ? 'blocked' : 'available' }] : [], nextOffset: relationship === 'friend' && !second ? 20 : null, eligibleCount: 80, evaluatedCount: 79, status: 'partial', provisional: true } })
    }
    if (path.endsWith('/leaderboard')) return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } })
    if (path === '/members/search') return route.fulfill({ json: { items: relationship === 'blocked' ? [] : [{ ...peer, relationship }], nextCursor: url.searchParams.has('after') ? null : peer.memberId } })
    if (path === '/me/friends' || path === '/me/blocks') return route.fulfill({ json: { items: relationship === (path.endsWith('blocks') ? 'blocked' : 'friend') ? [{ ...peer, relationship }] : [], nextCursor: null } })
    if (path === '/me/friend-requests' && method === 'GET') return route.fulfill({ json: { items: relationship === url.searchParams.get('direction') ? [{ id: peer.requestId, status: 'pending', peer: { ...peer, relationship } }] : [], nextCursor: null } })
    if (path === '/me/friend-requests') { expect(req.postDataJSON()).toEqual({ targetMemberId: peer.memberId }); relationship = 'outgoing'; return route.fulfill({ json: { id: peer.requestId, status: 'pending' } }) }
    if (path.endsWith('/accept')) relationship = 'friend'
    else if (path.startsWith('/me/blocks/')) relationship = method === 'PUT' ? 'blocked' : 'none'
    else if (path.startsWith('/me/friend-requests/') || path.startsWith('/me/friends/')) relationship = 'none'
    else throw new Error(`Unhandled member fixture: ${method} ${path}`)
    return route.fulfill({ status: 204 })
  })
  return { setRelationship: (value: string) => { relationship = value }, failWrites: (value: boolean) => { failure = value }, failSummary: (value: boolean) => { summaryFailure = value } }
}
