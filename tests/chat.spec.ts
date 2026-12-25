import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { arenaSession } from './arena-fixture'

const api = 'https://api.orne.test/api/v1'
type Line = Record<string, unknown>
const line = (seq: number, text: string, sender: Line = { kind: 'member', id: 'whale', name: '고래' }, change = seq): Line =>
  ({ id: `m${seq}`, seq, change, status: 'visible', sender, text, data: null, at: '2026-12-25T05:10:11.123Z' })

/** A room at number 121 with one line, on a socket the test pushes frames through. */
async function server(page: Page, options: { member?: boolean; open?: boolean; capability?: boolean; hidden?: string[] } = {}) {
  const { member = false, open = true, capability = true, hidden = [] } = options
  const reads: string[] = [], frames: Line[] = [], posts: Line[] = [], blocks: string[] = []
  const state = { changes: { from: 121, to: 121, reload: false, more: false, items: [] as Line[] }, at: 121, statusReads: 0, sockets: 0, lose: 0 }
  let socket: WebSocketRoute | undefined
  if (member) await arenaSession(page)
  await page.route(`${api}/**`, async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', '')
    if (path === '/site-status') { state.statusReads++; return route.fulfill({ json: { maintenance: false, features: open ? { chat: true } : {}, capabilities: capability ? { chat: 1 } : {} } }) }
    if (path.includes('/chat')) reads.push(`${request.method()} ${path}${url.search}`)
    if (path === '/chat/rooms/main/messages') return route.fulfill({ json: { room: 'main', at: state.at, locked: false, slowSeconds: 0, before: null, items: [line(120, '오늘 많이 빠지네요'), line(121, '따라 한 이름', { kind: 'member', id: 'copy', name: '시세 봇' })] } })
    if (path === '/chat/rooms/main/changes') return route.fulfill({ json: { room: 'main', ...state.changes } })
    if (path === '/me/chat') return route.fulfill({ json: { canWrite: true, reason: null, until: null, authorId: null, hiddenAuthors: hidden } })
    if (path === '/me/chat/rooms/main/messages') {
      posts.push(request.postDataJSON())
      if (state.lose > 0) { state.lose--; return route.abort('failed') }
      return route.fulfill({ json: line(122, String(request.postDataJSON().text), { kind: 'member', id: 'mine', name: '나' }) })
    }
    if (path.startsWith('/me/chat/blocks/')) { blocks.push(path); hidden.push('whale'); return route.fulfill({ status: 204 }) }
    if (member) return route.fallback()
    return route.fulfill({ json: { items: [], nextCursor: null, nextBefore: null, status: 'unavailable', reasons: [] } })
  })
  await page.routeWebSocket(/\/api\/v1\/ws/, ws => {
    state.sockets++
    socket = ws
    ws.onMessage(raw => {
      const frame = JSON.parse(String(raw)) as Line
      frames.push(frame)
      if (frame.type === 'chat.subscribe') ws.send(JSON.stringify({ v: 1, type: 'chat.subscribed', re: frame.id, room: 'main', at: state.at }))
    })
    ws.send(JSON.stringify({ v: 1, type: 'hello', seq: 1, data: { v: 1, id: 'abcdefghijklmnopqrstuv' } }))
  })
  const push = (from: number, to: number, items: Line[], reload = false) => socket?.send(JSON.stringify({ v: 1, type: 'chat.changes', room: 'main', from, to, reload, items }))
  return { reads, frames, posts, blocks, state, push, drop: () => socket?.close(), end: () => socket?.send(JSON.stringify({ v: 1, type: 'chat.ended', room: 'main', code: 'FEATURE_CLOSED' })) }
}
const openChat = async (page: Page) => {
  await page.goto('/')
  await expect(page.locator('.chat-message')).not.toHaveCount(0)
}
const texts = (page: Page) => page.locator('.chat-bubble').allInnerTexts()

for (const [name, options] of [['the area is closed', { open: false }], ['the server lacks the capability', { capability: false }], ['the page has no room beside the market', { width: 1100 }]] as const)
  test(`nothing shows and nothing is asked while ${name}`, async ({ page }) => {
    const { width = 1440, ...switches } = options as { width?: number; open?: boolean; capability?: boolean }
    await page.setViewportSize({ width, height: 1000 })
    const s = await server(page, { member: true, ...switches })
    await page.goto('/')
    await expect.poll(() => s.state.statusReads).toBeGreaterThan(0)
    await expect(page.locator(width < 1180 ? '.market-spotlight' : '.market-board')).toBeVisible()
    await page.waitForTimeout(1500)
    await expect(page.locator('.chat-column, .chat-room, [data-chat]')).toHaveCount(0)
    expect(s.reads).toEqual([])
    expect(s.frames.filter(frame => String(frame.type).startsWith('chat.'))).toEqual([])
  })

test('a gap is filled, repeats are ignored, a removed line leaves and another page unsubscribes', async ({ page }) => {
  const s = await server(page)
  await openChat(page)
  expect(await texts(page)).toEqual(['오늘 많이 빠지네요', '따라 한 이름'])
  // Only the sender's kind makes a bot, never the name.
  await expect(page.locator('.chat-message[data-bot]')).toHaveCount(0)

  s.push(121, 122, [line(122, '바로 이어진 글')])
  await expect.poll(() => texts(page)).toContain('바로 이어진 글')
  expect(s.reads.filter(read => read.includes('/changes'))).toEqual([])

  s.state.changes = { from: 122, to: 125, reload: false, more: false, items: [line(123, '빠졌던 글'), line(125, '나중 글')] }
  s.push(124, 125, [line(125, '나중 글')])
  await expect.poll(() => texts(page)).toEqual(['오늘 많이 빠지네요', '따라 한 이름', '바로 이어진 글', '빠졌던 글', '나중 글'])
  expect(s.reads.filter(read => read.includes('/changes'))).toEqual(['GET /chat/rooms/main/changes?after=122'])

  s.push(124, 125, [line(125, '나중 글')])
  s.push(125, 126, [{ id: 'm120', seq: 120, change: 126, status: 'removed' }])
  await expect.poll(() => texts(page)).toEqual(['따라 한 이름', '바로 이어진 글', '빠졌던 글', '나중 글'])

  await page.getByRole('link', { name: '모의매매' }).first().click()
  await expect(page.locator('.chat-column')).toHaveCount(0)
  await expect.poll(() => s.frames.map(frame => frame.type)).toContain('chat.unsubscribe')
})

test('a new connection asks once for what it missed, and the server can end the room', async ({ page }) => {
  const s = await server(page)
  await openChat(page)
  s.state.changes = { from: 121, to: 122, reload: false, more: false, items: [line(122, '끊긴 사이의 글')] }
  s.state.at = 122
  await s.drop()
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContain('끊긴 사이의 글')
  expect(s.state.sockets).toBe(2)
  expect(s.reads.filter(read => read.includes('/messages'))).toHaveLength(1)
  s.end()
  await expect(page.locator('.chat-column')).toHaveCount(0)
})

test('a line whose answer was lost is sent again with the same key and shows once', async ({ page }) => {
  const s = await server(page, { member: true })
  s.state.lose = 1
  await openChat(page)
  await page.getByRole('textbox', { name: '메시지' }).fill('<b>안녕하세요</b> https://example.com')
  await page.getByRole('button', { name: '보내기' }).click()
  await expect(page.locator('.chat-message[data-mine]')).toHaveCount(1)
  s.push(121, 122, [line(122, '<b>안녕하세요</b> https://example.com', { kind: 'member', id: 'mine', name: '나' })])
  s.push(122, 123, [line(123, '다음 글')])
  await expect.poll(() => texts(page)).toEqual(['오늘 많이 빠지네요', '따라 한 이름', '<b>안녕하세요</b> https://example.com', '다음 글'])
  await expect(page.locator('.chat-bubble a')).toHaveCount(0)
  expect(s.posts).toHaveLength(2)
  expect(new Set(s.posts.map(post => post.clientKey)).size).toBe(1)
  await expect(page.getByRole('textbox', { name: '메시지' })).toHaveValue('')
})

test('a visitor reads but cannot write, report or block', async ({ page }) => {
  const s = await server(page)
  await openChat(page)
  const chat = page.locator('.chat-column')
  await expect(chat.getByText('로그인하면 대화에 참여할 수 있어요.')).toBeVisible()
  await expect(chat.getByRole('link', { name: '로그인' })).toBeVisible()
  await expect(chat.getByRole('textbox')).toHaveCount(0)
  await expect(chat.locator('.chat-more')).toHaveCount(0)
  expect(s.reads.filter(read => read.includes('/me/chat'))).toEqual([])
})

test('lines of blocked members stay hidden, and blocking hides them at once', async ({ page }) => {
  const s = await server(page, { member: true, hidden: ['copy'] })
  await openChat(page)
  expect(await texts(page)).toEqual(['오늘 많이 빠지네요'])
  await page.getByRole('button', { name: '고래 글 메뉴' }).click()
  await page.getByRole('button', { name: '차단', exact: true }).click()
  await page.getByRole('button', { name: '차단하기' }).click()
  await expect(page.locator('.chat-message')).toHaveCount(0)
  expect(s.blocks).toEqual(['/me/chat/blocks/whale'])
})
