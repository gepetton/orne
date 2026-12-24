/**
 * Member channel on the API websocket (`/api/v1/ws`), used while a practice or Arena trading
 * screen is open.
 *
 * - `auth{token}` sends the same access token REST sends in `Authorization`; it is sent again when
 *   Supabase refreshes it. Logout, another member or a hidden tab closes the connection.
 * - `private.subscribe{topics}` per topic: `personal` (order, fill and position notices) or
 *   `arena:<competitionId>` (`financial` notices: fills, conversions, funding, closes; `command` with the
 *   clientKey of each committed order, position exit or conversion the member sent). A notice only
 *   tells the screen to reread its REST pages; `live` and `resync` mean the same, so a reconnect
 *   always ends on a fresh REST snapshot. Without the socket the screen polls.
 * - `order.place` / `order.cancel` run the REST order path on the server (`scope:personal`, or
 *   `scope:arena` with the REST route `kind`). The reply is bound to the request id. A lost reply is
 *   an unknown outcome: the ticket keeps the same clientKey for retry.
 *
 * `VITE_PRIVATE_SOCKET=off` turns the channel off; `VITE_SOCKET_ORDERS=off` keeps orders on REST.
 * The server advertises `privateSocket`, `socketOrders` and `arenaSocketOrders` in the site status.
 */
import { apiOrigin, authClient } from '../auth/client'
import { authStore } from '../auth/session'
import { MemberApiError } from '../account/api'

export type PrivateNotice = 'live' | 'down' | 'resync' | 'order' | 'fill' | 'position' | 'financial' | 'command'
/** `data` is the committed record a notice carries, such as the practice order of an `order` or `fill` notice; for `command` it is the request's `{ clientKey }`. */
type Listener = (notice: PrivateNotice, data?: unknown) => void
export type OrderScope = 'personal' | 'arena'
type Reply = { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }

const format = 1
const channelSetting: string = import.meta.env.VITE_PRIVATE_SOCKET?.trim() || 'on'
const orderSetting: string = import.meta.env.VITE_SOCKET_ORDERS?.trim() || 'on'
const replyTimeoutMs = 10_000
// Refusals before the order ran (feature off, socket not signed in): REST is safe to use instead.
const restFallbackCodes = new Set(['PRIVATE_CHANNEL_DISABLED', 'SOCKET_ORDERS_DISABLED', 'UNSUPPORTED_ORDER_SCOPE', 'UNSUPPORTED_ORDER_KIND', 'AUTH_REQUIRED', 'INVALID_MESSAGE'])
const noticeEvents = new Set<PrivateNotice>(['order', 'fill', 'position', 'financial', 'command'])
const orderCapability: Record<OrderScope, string> = { personal: 'socketOrders', arena: 'arenaSocketOrders' }

// Topics the open screens want, and the ones the server acknowledged on the current socket.
const topics = new Map<string, Set<Listener>>()
const subscribed = new Set<string>()
const replies = new Map<string, Reply>()
let capabilities: Promise<Record<string, unknown>> | undefined
let capabilityCheckedAt = 0
let socket: WebSocket | undefined
let liveMember: string | undefined
let requestCount = 0
let retryMs = 3000
let retryTimer: ReturnType<typeof setTimeout> | undefined
let detach: (() => void) | undefined

function siteCapabilities(): Promise<Record<string, unknown>> {
  if (!apiOrigin) return Promise.resolve({})
  if (capabilities && Date.now() - capabilityCheckedAt < 300_000) return capabilities
  capabilityCheckedAt = Date.now()
  capabilities = fetch(`${apiOrigin}/api/v1/site-status`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) })
    .then(async response => {
      if (!response.ok) { void response.body?.cancel().catch(() => {}); return {} }
      const status: unknown = await response.json()
      const listed = status && typeof status === 'object' ? (status as { capabilities?: unknown }).capabilities : undefined
      return listed && typeof listed === 'object' && !Array.isArray(listed) ? listed as Record<string, unknown> : {}
    }).catch(() => ({}))
  return capabilities
}

function emit(topic: string, notice: PrivateNotice, data?: unknown) { topics.get(topic)?.forEach(listener => listener(notice, data)) }

function listening() { return topics.size > 0 }

/** The socket is no longer signed in: every acknowledged topic goes back to polling. */
function signedOut() {
  liveMember = undefined
  const down = [...subscribed]
  subscribed.clear()
  down.forEach(topic => emit(topic, 'down'))
}

function socketUrl() {
  const url = new URL('/api/v1/ws', apiOrigin ?? undefined)
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
  return url.toString()
}

function request(ws: WebSocket, type: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const id = `m${++requestCount}`
    const timer = setTimeout(() => { replies.delete(id); reject(new Error('SOCKET_REPLY_TIMEOUT')) }, replyTimeoutMs)
    replies.set(id, { resolve, reject, timer })
    try { ws.send(JSON.stringify({ v: format, type, id, ...body })) }
    catch { clearTimeout(timer); replies.delete(id); reject(new Error('SOCKET_CLOSED')) }
  })
}

function failReplies(error: Error) {
  replies.forEach(reply => { clearTimeout(reply.timer); reply.reject(error) })
  replies.clear()
}

async function token(): Promise<{ member: string; token: string } | null> {
  const member = authStore.getSnapshot().user?.member.id
  if (!authClient || !member) return null
  const { data, error } = await authClient.auth.getSession()
  if (error || !data.session || member !== authStore.getSnapshot().user?.member.id) return null
  return { member, token: data.session.access_token }
}

async function signIn(ws: WebSocket) {
  const credential = await token()
  if (!credential || socket !== ws) { stop(); return }
  try { await request(ws, 'auth', { token: credential.token }) }
  catch {
    // Closed area, connection limit or refused token: stay on polling until the next reconnect.
    if (socket === ws) ws.close(1000)
    return
  }
  if (socket !== ws) return
  liveMember = credential.member
  retryMs = 3000
  await subscribeTopics(ws, [...topics.keys()])
  // Nothing to hear on this connection (closed area, not a participant): poll until a reconnect.
  if (socket === ws && subscribed.size === 0) ws.close(1000)
}

/** One request per topic, so a refused Arena topic does not keep practice notices off. */
async function subscribeTopics(ws: WebSocket, wanted: string[]) {
  await Promise.all(wanted.map(async topic => {
    try { await request(ws, 'private.subscribe', { topics: [topic] }) }
    catch { return }
    if (socket !== ws || !liveMember || !topics.has(topic) || subscribed.has(topic)) return
    subscribed.add(topic)
    emit(topic, 'live')
  }))
}

function connect() {
  clearTimeout(retryTimer)
  if (socket || !listening() || document.hidden) return
  const ws = new WebSocket(socketUrl())
  socket = ws
  ws.onmessage = message => {
    if (typeof message.data !== 'string') return
    let frame: Record<string, unknown>
    try { frame = JSON.parse(message.data) as Record<string, unknown> } catch { return }
    if (!frame || frame.v !== format) return
    const re = typeof frame.re === 'string' ? frame.re : ''
    const reply = replies.get(re)
    if (reply) {
      replies.delete(re); clearTimeout(reply.timer)
      if (frame.type === 'error') reply.reject(new MemberApiError(typeof frame.status === 'number' ? frame.status : 400, typeof frame.code === 'string' ? frame.code : 'API_ERROR'))
      else reply.resolve(frame)
      return
    }
    // The first display event shows the server accepted the connection.
    if (frame.type === 'hello') { void signIn(ws); return }
    if (frame.type !== 'private' || !liveMember) return
    const event = frame.event as PrivateNotice | 'revoked' | 'closed'
    const topic = typeof frame.topic === 'string' ? frame.topic : undefined
    if (event === 'revoked') { signedOut(); void signIn(ws); return }
    if (event === 'closed') {
      if (topic && subscribed.delete(topic)) emit(topic, 'down')
      if (subscribed.size === 0) ws.close(1000)
      return
    }
    if (event === 'resync') { (topic ? [topic] : [...subscribed]).forEach(t => { if (subscribed.has(t)) emit(t, 'resync') }); return }
    if (topic && subscribed.has(topic) && noticeEvents.has(event)) {
      // A command notice has no record: the server puts the request's key on the frame itself.
      emit(topic, event, event === 'command' ? { clientKey: frame.clientKey } : frame.data)
    }
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = undefined
    failReplies(new Error('SOCKET_CLOSED'))
    signedOut()
    if (!listening() || document.hidden) return
    const wait = retryMs * (0.8 + Math.random() * 0.4)
    retryMs = Math.min(30_000, retryMs * 2)
    retryTimer = setTimeout(connect, wait)
  }
}

function stop() {
  clearTimeout(retryTimer)
  const ws = socket
  socket = undefined
  failReplies(new Error('SOCKET_CLOSED'))
  signedOut()
  if (ws) {
    try { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ v: format, type: 'logout' })) } catch { /* closing */ }
    ws.close(1000)
  }
}

function attach() {
  const visibility = () => { if (document.hidden) stop(); else connect() }
  let member = authStore.getSnapshot().user?.member.id
  const unsubscribeAuth = authStore.subscribe(() => {
    const next = authStore.getSnapshot().user?.member.id
    if (next === member) return
    member = next
    stop()
    if (next) connect()
  })
  const refreshed = authClient?.auth.onAuthStateChange(event => {
    // A refreshed token replaces the one the server rechecks; the topics stay.
    if (event === 'TOKEN_REFRESHED' && socket && liveMember) void token().then(credential => {
      if (credential && socket && credential.member === liveMember) request(socket, 'auth', { token: credential.token }).catch(() => {})
    })
    if (event === 'SIGNED_OUT') stop()
  })
  document.addEventListener('visibilitychange', visibility)
  return () => {
    unsubscribeAuth()
    refreshed?.data.subscription.unsubscribe()
    document.removeEventListener('visibilitychange', visibility)
  }
}

/**
 * Listens for the member's notices of one topic (`personal` or `arena:<competitionId>`) while
 * subscribed. Returns the unsubscribe function.
 */
export function subscribePrivateNotices(topic: string, listener: Listener): () => void {
  const first = !listening()
  let set = topics.get(topic)
  const added = !set
  if (!set) topics.set(topic, set = new Set())
  set.add(listener)
  if (first && channelSetting !== 'off' && typeof WebSocket !== 'undefined' && apiOrigin && authClient) {
    void siteCapabilities().then(listed => {
      if (!listening() || listed.privateSocket !== format) return
      detach ??= attach()
      connect()
    })
  } else if (added && socket && liveMember && socket.readyState === WebSocket.OPEN) void subscribeTopics(socket, [topic])
  if (subscribed.has(topic)) listener('live')
  return () => {
    const current = topics.get(topic)
    if (!current?.delete(listener) || current.size > 0) return
    topics.delete(topic)
    if (subscribed.delete(topic) && socket && listening()) request(socket, 'private.unsubscribe', { topics: [topic] }).catch(() => {})
    if (listening()) return
    detach?.(); detach = undefined
    stop()
  }
}

/** Listens for the member's practice notices while subscribed. Returns the unsubscribe function. */
export function subscribePersonalNotices(listener: Listener): () => void {
  return subscribePrivateNotices('personal', listener)
}

async function socketOrders(scope: OrderScope): Promise<WebSocket | null> {
  if (orderSetting === 'off' || !liveMember || !socket || socket.readyState !== WebSocket.OPEN) return null
  if (liveMember !== authStore.getSnapshot().user?.member.id) return null
  const listed = await siteCapabilities()
  return listed[orderCapability[scope]] === 1 ? socket : null
}

/**
 * Sends an order command over the socket when it is signed in, otherwise returns null and the caller
 * uses REST. A refusal that happened before the order ran also returns null.
 */
export async function socketOrderCommand<T>(type: 'order.place' | 'order.cancel', body: Record<string, unknown>, scope: OrderScope = 'personal'): Promise<{ data: T } | null> {
  const ws = await socketOrders(scope)
  if (!ws) return null
  try {
    const reply = await request(ws, type, { ...body, scope })
    return { data: reply.data as T }
  } catch (error) {
    // Each of these codes is answered before the order service runs; REST reads a fresh token.
    if (error instanceof MemberApiError && restFallbackCodes.has(error.code)) return null
    throw error
  }
}
