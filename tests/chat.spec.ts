import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { arenaFixture, arenaSession, contestId } from './arena-fixture'

const api = 'https://api.orne.test/api/v1'
type Line = Record<string, unknown>
const line = (seq: number, text: string, sender: Line = { kind: 'member', id: 'whale', name: '고래' }, change = seq): Line =>
  ({ id: `m${seq}`, seq, change, status: 'visible', sender, text, data: null, at: '2026-12-25T05:10:11.123Z' })

/** A room at number 121 with one line, on a socket the test pushes frames through. */
async function server(page: Page, options: { member?: boolean; open?: boolean; capability?: boolean; hidden?: string[] } = {}) {
  const { member = false, open = true, capability = true, hidden = [] } = options
  const reads: string[] = [], frames: Line[] = [], posts: Line[] = [], blocks: string[] = []
  const state = { changes: { from: 121, to: 121, reload: false, more: false, items: [] as Line[] }, at: 121, statusReads: 0, sockets: 0, lose: 0, viewers: undefined as unknown }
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
      if (frame.type === 'chat.subscribe') ws.send(JSON.stringify({ v: 1, type: 'chat.subscribed', re: frame.id, room: 'main', at: state.at, ...(state.viewers === undefined ? {} : { viewers: state.viewers }) }))
    })
    ws.send(JSON.stringify({ v: 1, type: 'hello', seq: 1, data: { v: 1, id: 'abcdefghijklmnopqrstuv' } }))
  })
  const push = (from: number, to: number, items: Line[], reload = false) => socket?.send(JSON.stringify({ v: 1, type: 'chat.changes', room: 'main', from, to, reload, items }))
  const watch = (viewers: unknown) => socket?.send(JSON.stringify({ v: 1, type: 'chat.viewers', room: 'main', viewers }))
  return { reads, frames, posts, blocks, state, push, watch, drop: () => socket?.close(), end: () => socket?.send(JSON.stringify({ v: 1, type: 'chat.ended', room: 'main', code: 'FEATURE_CLOSED' })) }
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

  await page.getByRole('link', { name: '서비스 소개' }).first().click()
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

test('folding the chat stops it and keeps the draft, folding the news stops it, and a reload keeps both folded', async ({ page }) => {
  const s = await server(page, { member: true })
  let newsReads = 0
  await page.route(`${api}/site-status`, route => route.fulfill({ json: { maintenance: false, features: { chat: true, news: true }, capabilities: { chat: 1, news: 1 } } }))
  await page.route(`${api}/news?**`, route => { newsReads++; return route.fulfill({ json: { items: [{ id: 'a', kind: 'disclosure', source: { id: 'dart' }, title: '공시 제목', publisher: 'DART', url: 'https://example.com/a', publishedOn: '2026-12-24', seenAt: '2026-12-24T01:15:00Z' }] } }) })
  await openChat(page)
  const news = page.getByRole('complementary', { name: '뉴스' }), chat = page.getByRole('complementary', { name: '채팅' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const boardWidth = () => page.locator('.market-board-main').evaluate(board => board.getBoundingClientRect().width)
  await expect(news).toContainText('공시 제목')
  const before = await boardWidth()
  await page.getByRole('textbox', { name: '메시지' }).fill('쓰던 글')

  await button('채팅 접기').click()
  await expect(chat).toHaveCount(0)
  await expect(button('채팅 열기')).toBeFocused()
  await expect.poll(() => s.frames.at(-1)?.type).toBe('chat.unsubscribe')
  await button('뉴스 접기').click()
  await expect(news).toHaveCount(0)
  await expect(button('뉴스 열기')).toBeFocused()
  await expect(page.locator('.market-board-promotions')).toBeVisible()
  expect(await boardWidth()).toBeGreaterThan(before + 300)

  await button('채팅 열기').click()
  await expect(button('채팅 접기')).toBeFocused()
  await expect(page.getByRole('textbox', { name: '메시지' })).toHaveValue('쓰던 글')
  await button('채팅 접기').click()

  const asked = { chat: s.reads.length, frames: s.frames.filter(frame => frame.type === 'chat.subscribe').length, news: newsReads }
  await page.reload()
  await expect(button('채팅 열기')).toBeVisible()
  await expect(button('뉴스 열기')).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.locator('.chat-column')).toHaveCount(0)
  expect({ chat: s.reads.length, frames: s.frames.filter(frame => frame.type === 'chat.subscribe').length, news: newsReads }).toEqual(asked)
  await button('뉴스 열기').click()
  await expect(news).toContainText('공시 제목')
  await expect(button('뉴스 접기')).toBeFocused()
})

test('on a wide screen the chat stands beside practice from the start, the ticket moves only by folding, and the draft follows to another page', async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1000 })
  const s = await server(page, { member: true })
  await page.goto('/practice')
  const chat = page.getByRole('complementary', { name: '채팅' }), ticket = page.locator('.terminal-ticket'), input = page.getByRole('textbox', { name: '메시지' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const edges = (target: typeof chat) => target.evaluate(box => { const { left, right, width } = box.getBoundingClientRect(); return { left, right, width } })
  const place = () => edges(ticket)
  await expect(chat.locator('.chat-message')).toHaveCount(2)
  await expect(ticket).toBeVisible()
  const beside = await place()
  expect(beside.right).toBeLessThanOrEqual((await edges(chat)).left)
  expect((await edges(page.locator('.terminal-analysis'))).width).toBeGreaterThanOrEqual(474)

  await input.fill('쓰던 글')
  s.push(121, 122, [line(122, '새로 온 글')])
  await expect.poll(() => texts(page)).toContain('새로 온 글')
  await expect(input).toBeFocused()
  expect(await place()).toEqual(beside)
  await page.getByRole('link', { name: '마켓', exact: true }).first().click()
  await expect(page.locator('.market-board')).toBeVisible()
  await expect(input).toHaveValue('쓰던 글')
  await input.press('Enter')
  await expect(page.locator('.chat-message[data-mine]')).toHaveCount(1)
  expect(s.posts).toHaveLength(1)

  await page.goto('/practice')
  await expect(ticket).toBeVisible()
  await button('채팅 접기').click()
  await expect(button('채팅 열기')).toBeFocused()
  expect((await place()).left).toBeGreaterThan(beside.left)
  await button('채팅 열기').click()
  await expect.poll(place).toEqual(beside)

  // The Arena has the same place for it.
  await arenaFixture(page, { joined: true })
  await page.goto(`/arena/trade?contest=${contestId}`)
  await expect(chat.locator('.chat-message')).not.toHaveCount(0)
  await expect.poll(place).toEqual(beside)

  // Short of room the chat starts folded and opens over the chart, beside the ticket.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(chat).toHaveCount(0)
  const narrow = await place()
  await button('채팅 열기').click()
  expect((await edges(chat)).right).toBeLessThanOrEqual(narrow.left + 1)
  expect(await place()).toEqual(narrow)
})

/** Every place the chart and the ticket, or what holds their place, have had since the page began to load. */
const watchPlaces = (page: Page) => page.addInitScript(() => {
  const places: string[] = []
  Object.assign(window, { places })
  const look = () => {
    const parts = document.querySelector('.terminal-workspace')?.children
    const box = parts && parts.length > 2 ? document.querySelector('.terminal-workspace')?.getBoundingClientRect() : undefined, at = box ? `${box.left} ${box.right}` : ''
    if (at && places.at(-1) !== at) places.push(at)
    requestAnimationFrame(look)
  }
  look()
})

for (const width of [1366, 1470, 1536]) test(`at ${width}px the chat of the trading pages starts folded, opens beside the chart and is remembered apart from the market`, async ({ page }) => {
  const s = await server(page, { member: true })
  await arenaFixture(page, { joined: true })
  // The server answers late, so that a place that comes or goes would be seen.
  await page.route(`${api}/site-status`, async route => { await new Promise(resolve => setTimeout(resolve, 600)); return route.fallback() })
  await watchPlaces(page)
  await page.setViewportSize({ width, height: 900 })
  const chat = page.getByRole('complementary', { name: '채팅' }), ticket = page.locator('.terminal-ticket'), chart = page.locator('.terminal-analysis')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const box = (target: typeof chat) => target.evaluate(element => { const { left, right, width } = element.getBoundingClientRect(); return { left, right, width } })
  const places = () => page.evaluate(() => (window as unknown as { places: string[] }).places)
  const trade = `/arena/trade?contest=${contestId}`

  // An open chat of the market does not open this one.
  await page.goto('/')
  await expect(chat).toBeVisible()
  for (const path of ['/practice', trade]) {
    await page.goto(path)
    await expect(button('채팅 열기')).toBeVisible()
    await expect(ticket).toBeVisible()
    await expect(chat).toHaveCount(0)
    expect(await places()).toHaveLength(1)
  }
  const folded = { ticket: await box(ticket), chart: await box(chart) }
  await button('채팅 열기').click()
  await expect(button('채팅 접기')).toBeFocused()
  await expect(chat.locator('.chat-message')).toHaveCount(2)
  const opened = { ticket: await box(ticket), chart: await box(chart) }
  expect(opened.ticket.right).toBeLessThanOrEqual((await box(chat)).left)
  expect(opened.chart.right).toBeLessThanOrEqual(opened.ticket.left)
  expect(opened.chart.width).toBeLessThan(folded.chart.width)

  // Open the next time as well, from the first frame, and with the chat of the market folded.
  await page.goto('/')
  await button('채팅 접기').click()
  for (const path of ['/practice', trade]) {
    await page.goto(path)
    await expect(chat).toBeVisible()
    await expect(ticket).toBeVisible()
    expect(await box(ticket)).toEqual(opened.ticket)
    expect(await places()).toHaveLength(1)
  }
  await button('채팅 접기').click()
  await expect(button('채팅 열기')).toBeFocused()
  expect(await box(ticket)).toEqual(folded.ticket)
  await page.goto('/')
  await button('채팅 열기').click()
  await page.goto('/practice')
  await expect(button('채팅 열기')).toBeVisible()
  await expect(chat).toHaveCount(0)
  expect(await places()).toHaveLength(1)
  expect(s.posts).toEqual([])
})

test('practice and the Arena have no chat while it is closed', async ({ page }) => {
  const s = await server(page, { member: true, open: false })
  await arenaFixture(page)
  for (const path of ['/practice', '/arena']) {
    await page.goto(path)
    await expect(page.locator('.feature-page')).toBeVisible()
    await expect.poll(() => s.state.statusReads).toBeGreaterThan(0)
    await page.waitForTimeout(800)
    await expect(page.locator('.chat-column, [data-side-fold]')).toHaveCount(0)
    // Without it the trading columns reach the end of the window, with the space there is left of the chart.
    if (path === '/practice') expect(await page.locator('.terminal-ticket').evaluate(box => innerWidth - box.getBoundingClientRect().right)).toBe(20)
    else expect(await page.locator('.feature-page').evaluate(box => box.getBoundingClientRect().width)).toBe(1200)
  }
  expect(s.reads).toEqual([])
})

test('the number of viewers shows beside the title, follows the server and hides once the connection is lost', async ({ page }) => {
  const s = await server(page)
  s.state.viewers = 12
  await openChat(page)
  const column = page.getByRole('complementary', { name: '채팅' }), number = column.getByText(/명이 보고 있어요$/), head = column.locator('.chat-header')
  await expect(number).toHaveText('지금 12명이 보고 있어요')
  const fold = await head.getByRole('button').boundingBox()
  s.watch(1280)
  await expect(number).toHaveText('지금 1,280명이 보고 있어요')
  expect(await head.getByRole('button').boundingBox()).toEqual(fold)
  s.watch(-1)
  await expect(number).toHaveCount(0)
  s.watch(7)
  await expect(number).toHaveText('지금 7명이 보고 있어요')
  // The next connection does not say how many there are.
  s.state.viewers = undefined
  await s.drop()
  await expect(number).toHaveCount(0)
  await expect.poll(() => s.state.sockets, { timeout: 10_000 }).toBe(2)
  await expect(number).toHaveCount(0)
  await expect(column.locator('.chat-message')).toHaveCount(2)
  expect(await head.getByRole('button').boundingBox()).toEqual(fold)
})
