import { expect, test } from '@playwright/test'
import { visitPath, visitUrl } from '../src/lib/site/visit-path'

test('the visit count gets known addresses only, without queries, ids or the pages of operators and login codes', () => {
  const site = 'https://example.com'
  for (const [address, sent] of [
    ['/?filing=527e700a#x', '/'], ['/markets', '/'], ['/landing2/', '/about'], ['/privacy?version=1', '/privacy'],
    ['/markets/sk-hynix?x=1', '/markets/sk-hynix'], ['/markets/demo-sk-hynix', '/markets/sk-hynix'], ['/markets/someone@example.com', '/markets/[id]'],
    ['/competitions/trade?contest=c1', '/arena/trade'], ['/arena/?contest=c1&view=leaderboard', '/arena'], ['/login#access_token=t', '/login'],
    ['/calendar/e1', '/calendar/[id]'], ['/groups/invite/token', '/[unknown]'], ['/me/someone', '/[unknown]'], ['/%E0%A4%A', '/[unknown]'],
  ] as const) expect(visitUrl(site + address), address).toBe(site + sent)
  for (const address of ['/admin', '/admin/members?q=n', '/ADMIN/x', '/auth/callback?code=c', '/auth']) expect(visitUrl(site + address), address).toBeNull()
  // A page is not told again for its own redirect.
  expect(visitPath('/competitions')).toBe(visitPath('/arena'))
})
