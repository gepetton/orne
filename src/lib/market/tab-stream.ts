import { retryAfterMs } from '../retry-after'
import { marketOrigin } from './http'

/**
 * One public display stream per tab, used only where the API advertises the `unifiedStream`
 * capability. Overseas reference rows arrive as full rows and then field patches; domestic views
 * carry the same frames as their dedicated stream. Display only.
 *
 * Transport: a websocket (`/api/v1/ws`) where the API also advertises `streamSocket`; keys change
 * by message on the connection. A socket that cannot open falls back to the SSE stream
 * (`/api/v1/stream` with subscription POSTs) for a while. Consumers see the same rows either way.
 */
export type TabRow = Record<string, unknown> & { key: string }
export type QuoteSink = { rows: (rows: TabRow[], sentAt?: number) => void; down: () => void; disabled: () => void }
export type ViewSink = {
  frame: (snapshot: boolean, data: unknown) => void
  unavailable: (code: string) => void
  down: () => void
  disabled: () => void
}

const format = 1
// Rows of removed keys stay for a later re-add. The server keeps at most 64 for 60 seconds.
const rowCacheLimit = 256
const changeDelayMs = 50
const maxFrame = 256 * 1024
const socketFormat = 1
// After a socket fails to open (proxy without upgrade, blocked network), stay on SSE this long.
const socketRetryMs = 10 * 60_000
const socketSetting: string = import.meta.env.VITE_MARKET_STREAM_SOCKET?.trim() || 'on'

let capabilities: Promise<Record<string, unknown>> | undefined
let capabilityCheckedAt = 0
// A server that advertised the stream but refused its contract stays on the dedicated streams.
let disabled = false

function siteCapabilities(): Promise<Record<string, unknown>> {
  if (!marketOrigin) return Promise.resolve({})
  if (capabilities && Date.now() - capabilityCheckedAt < 300_000) return capabilities
  capabilityCheckedAt = Date.now()
  capabilities = fetch(`${marketOrigin}/api/v1/site-status`, {
    cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000),
  }).then(async response => {
    if (!response.ok) { void response.body?.cancel().catch(() => {}); return {} }
    const status: unknown = await response.json()
    const listed = status && typeof status === 'object' ? (status as { capabilities?: unknown }).capabilities : undefined
    return listed && typeof listed === 'object' && !Array.isArray(listed) ? listed as Record<string, unknown> : {}
  }).catch(() => ({}))
  return capabilities
}

export function tabStreamSupported(): Promise<boolean> {
  if (disabled) return Promise.resolve(false)
  return siteCapabilities().then(listed => listed.unifiedStream === format)
}

let socketBlockedUntil = 0

async function socketWanted(): Promise<boolean> {
  if (socketSetting === 'off' || typeof WebSocket === 'undefined' || Date.now() < socketBlockedUntil) return false
  return siteCapabilities().then(listed => listed.streamSocket === socketFormat)
}

function socketUrl() {
  const url = new URL('/api/v1/ws', marketOrigin ?? undefined)
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
  return url.toString()
}

type Reply = { ok: boolean; code?: string; retryAfter?: number }

let quoteSink: QuoteSink | undefined
let quoteKeys = new Set<string>()
const views = new Map<string, ViewSink>()
let connection: AbortController | undefined
let connectionId: string | undefined
let socket: WebSocket | undefined
const replies = new Map<string, { ws: WebSocket; settle: (reply: Reply) => void }>()
let requestCount = 0
let serverItems = new Set<string>()
let serverViews = new Set<string>()
let rows = new Map<string, TabRow>()
let changeTimer: ReturnType<typeof setTimeout> | undefined
let changing = false
let retry: ReturnType<typeof setTimeout> | undefined
let failures = 0
let pausedUntil = 0
let lastEvent = 0
let watchdog: ReturnType<typeof setInterval> | undefined
let listening = false

function wanted() { return quoteKeys.size > 0 || views.size > 0 }

function disable() {
  disabled = true
  close()
  quoteSink?.disabled()
  for (const sink of [...views.values()]) sink.disabled()
}

function remember(key: string, row: TabRow) {
  rows.delete(key)
  rows.set(key, row)
  if (rows.size > rowCacheLimit) {
    const oldest = rows.keys().next().value
    if (oldest !== undefined) rows.delete(oldest)
  }
}

function merge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base }
  for (const [field, value] of Object.entries(patch)) {
    const current = base[field]
    result[field] = value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
      ? merge(current as Record<string, unknown>, value as Record<string, unknown>)
      : value
  }
  return result
}

function receiveQuotes(packet: Record<string, unknown>) {
  if (packet.v !== format || !Array.isArray(packet.items)) throw new Error('INVALID_TAB_QUOTES')
  const changed: TabRow[] = []
  for (const item of packet.items as unknown[]) {
    if (!item || typeof item !== 'object') throw new Error('INVALID_TAB_QUOTES')
    const { key, row, patch } = item as { key?: unknown; row?: unknown; patch?: unknown }
    if (typeof key !== 'string') throw new Error('INVALID_TAB_QUOTES')
    let next: TabRow
    if (row && typeof row === 'object' && !Array.isArray(row)) next = { ...(row as Record<string, unknown>), key }
    else if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
      const base = rows.get(key)
      // A patch always refers to a row this connection delivered. Without it, start over.
      if (!base) throw new Error('TAB_PATCH_WITHOUT_ROW')
      next = { ...merge(base, patch as Record<string, unknown>), key }
    } else throw new Error('INVALID_TAB_QUOTES')
    remember(key, next)
    if (quoteKeys.has(key)) changed.push(next)
  }
  const sentAt = typeof packet.sentAt === 'string' ? Date.parse(packet.sentAt) : NaN
  if (changed.length) quoteSink?.rows(changed, Number.isFinite(sentAt) ? sentAt : undefined)
}

function receive(type: string, packet: unknown) {
  lastEvent = Date.now()
  if (type === 'heartbeat') return
  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) throw new Error('INVALID_TAB_EVENT')
  const event = packet as Record<string, unknown>
  if (event.v !== format) throw new Error('INVALID_TAB_EVENT')
  if (type === 'hello') {
    if (typeof event.id !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(event.id)) throw new Error('INVALID_TAB_EVENT')
    connectionId = event.id
    failures = 0
    scheduleChange()
  } else if (type === 'quotes') receiveQuotes(event)
  else if (type === 'domestic') {
    // A view added by a change can deliver its first frame before the change's response arrives.
    const sink = typeof event.view === 'string' ? views.get(event.view) : undefined
    if (!sink) return
    if (typeof event.unavailable === 'string') sink.unavailable(event.unavailable)
    else if (typeof event.snapshot === 'boolean' && event.data && typeof event.data === 'object') sink.frame(event.snapshot, event.data)
    else throw new Error('INVALID_TAB_EVENT')
  }
  // status is advisory here: the site gate keeps its own check.
}

async function read(response: Response, controller: AbortController) {
  if (!response.body) throw new Error('INVALID_TAB_STREAM')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = ''
  try {
    while (connection === controller) {
      const { value, done } = await reader.read()
      if (done || connection !== controller) return
      pending += decoder.decode(value, { stream: true })
      let boundary: RegExpExecArray | null
      while ((boundary = /\r?\n\r?\n/.exec(pending))) {
        if (boundary.index > maxFrame) throw new Error('OVERSIZED_TAB_EVENT')
        const fields = pending.slice(0, boundary.index).split(/\r?\n/)
        pending = pending.slice(boundary.index + boundary[0].length)
        const type = fields.find(line => line.startsWith('event:'))?.slice(6).trim()
        if (!type || connection !== controller) continue
        const data = fields.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
        receive(type, type === 'heartbeat' ? undefined : JSON.parse(data))
      }
      if (pending.length > maxFrame) throw new Error('OVERSIZED_TAB_EVENT')
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function connect() {
  clearTimeout(retry)
  retry = undefined
  if (connection || disabled || !wanted() || document.hidden || !marketOrigin) return
  const wait = pausedUntil - Date.now()
  if (wait > 0) { retry = setTimeout(() => { void connect() }, Math.min(wait, 2_147_483_647)); return }
  const controller = new AbortController()
  connection = controller
  connectionId = undefined
  rows = new Map()
  lastEvent = Date.now()
  let fallBack = false
  try {
    if (await socketWanted()) {
      if (connection !== controller) return
      const outcome = await openSocket(controller)
      // A socket this tab closed itself (hidden, restart) is not a failure.
      fallBack = outcome === 'unreachable' && connection === controller
      // Use SSE right away; the socket is tried again after socketRetryMs.
      if (fallBack) socketBlockedUntil = Date.now() + socketRetryMs
    } else if (connection === controller) await openSse(controller)
  } catch {
    // Every consumer keeps its last valid display while the stream recovers.
  } finally {
    if (connection === controller) {
      connection = undefined
      connectionId = undefined
      controller.abort()
      quoteSink?.down()
      for (const sink of [...views.values()]) sink.down()
      if (wanted() && !document.hidden && !disabled) {
        const backoff = fallBack ? 0 : Math.min(30_000, 3000 * 2 ** Math.min(failures++, 3)) + Math.random() * 500
        retry = setTimeout(() => { void connect() }, Math.max(backoff, pausedUntil - Date.now()))
      }
    }
  }
}

async function openSse(controller: AbortController) {
  serverItems = new Set(quoteKeys)
  serverViews = new Set(views.keys())
  const query = new URLSearchParams()
  serverItems.forEach(key => query.append('item', key))
  serverViews.forEach(view => query.append('view', view))
  const response = await fetch(`${marketOrigin}/api/v1/stream?${query}`, {
    headers: { Accept: 'text/event-stream' }, cache: 'no-store', credentials: 'omit', signal: controller.signal,
  })
  if (response.status === 429 || response.status === 503) {
    pausedUntil = Date.now() + (retryAfterMs(response.headers.get('Retry-After')) ?? 15_000)
    void response.body?.cancel().catch(() => {})
    return
  }
  if (response.status === 400 || response.status === 404 || response.status === 405) {
    void response.body?.cancel().catch(() => {})
    if (connection === controller) { connection = undefined; disable() }
    return
  }
  if (!response.ok || !/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    void response.body?.cancel().catch(() => {})
    throw new Error('INVALID_TAB_STREAM')
  }
  await read(response, controller)
}

/**
 * Runs one websocket connection until it closes. The server starts with no keys; after `hello` the
 * usual change path subscribes the current set. 'unreachable' means it closed before `hello`
 * without a refusal code, so the caller falls back to SSE.
 */
function openSocket(controller: AbortController): Promise<'closed' | 'unreachable'> {
  serverItems = new Set()
  serverViews = new Set()
  return new Promise(resolve => {
    let ws: WebSocket
    try { ws = new WebSocket(socketUrl()) } catch { resolve('unreachable'); return }
    socket = ws
    let greeted = false
    let seq = 0
    let refusalWait: number | undefined
    const onAbort = () => { try { ws.close(1000) } catch { /* already closed */ } }
    controller.signal.addEventListener('abort', onAbort)
    ws.onmessage = message => {
      if (connection !== controller) return
      try {
        if (typeof message.data !== 'string' || message.data.length > maxFrame) throw new Error('OVERSIZED_TAB_EVENT')
        const frame: unknown = JSON.parse(message.data)
        if (!frame || typeof frame !== 'object' || Array.isArray(frame)) throw new Error('INVALID_TAB_EVENT')
        const { v, type, re, code, retryAfter } = frame as Record<string, unknown>
        if (v !== socketFormat || typeof type !== 'string') throw new Error('INVALID_TAB_EVENT')
        lastEvent = Date.now()
        if (type === 'ack' || type === 'pong' || type === 'error') {
          const wait = typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : undefined
          if (typeof re === 'string') {
            const pending = replies.get(re)
            if (pending?.ws !== ws) return
            replies.delete(re)
            pending.settle({ ok: type !== 'error', code: typeof code === 'string' ? code : undefined, retryAfter: wait })
          } else if (type === 'error') refusalWait = wait
          return
        }
        // Frames of one connection arrive in order; a gap means a broken relay, so start over.
        const next = (frame as { seq?: unknown }).seq
        if (next !== seq + 1) throw new Error('TAB_SEQUENCE_GAP')
        seq = next
        if (type === 'hello') greeted = true
        receive(type, (frame as { data?: unknown }).data)
      } catch {
        try { ws.close(4000) } catch { /* already closed */ }
      }
    }
    ws.onclose = event => {
      controller.signal.removeEventListener('abort', onAbort)
      if (socket === ws) socket = undefined
      for (const [id, pending] of [...replies]) {
        if (pending.ws !== ws) continue
        replies.delete(id)
        pending.settle({ ok: false, code: 'CLOSED' })
      }
      const refused = event.code === 4429 || event.code === 4503
      // Same waits as the SSE stream's 429 and 503 Retry-After.
      if (refused) pausedUntil = Date.now() + (refusalWait ?? (event.code === 4429 ? 15 : 3)) * 1000
      resolve(greeted || refused ? 'closed' : 'unreachable')
    }
  })
}

function request(ws: WebSocket, type: 'subscribe' | 'unsubscribe', items: string[], viewNames: string[]): Promise<Reply> {
  const id = `r${++requestCount}`
  return new Promise(resolve => {
    const timer = setTimeout(() => { replies.delete(id); resolve({ ok: false, code: 'TIMEOUT' }) }, 10_000)
    replies.set(id, { ws, settle: reply => { clearTimeout(timer); resolve(reply) } })
    try {
      ws.send(JSON.stringify({ v: socketFormat, type, id, items, views: viewNames }))
    } catch {
      replies.get(id)?.settle({ ok: false, code: 'CLOSED' })
      replies.delete(id)
    }
  })
}

function close() {
  clearTimeout(retry); retry = undefined
  clearTimeout(changeTimer); changeTimer = undefined
  const current = connection
  const id = connectionId
  // A closed websocket frees its slot by itself; the SSE stream needs the close request.
  const sse = !socket
  connection = undefined
  connectionId = undefined
  current?.abort()
  if (current && id && sse) release(id)
}

/**
 * Tells the server the connection is over, so its slot is free for this address at once instead of
 * after a failed write. A body-less POST needs no preflight; keepalive lets it leave on page hide.
 */
function release(id: string) {
  try {
    void fetch(`${marketOrigin}/api/v1/stream/${id}/close`, { method: 'POST', keepalive: true, cache: 'no-store', credentials: 'omit' })
      .then(response => { void response.body?.cancel().catch(() => {}) }, () => {})
  } catch {
    // The server still finds the closed socket on its next write.
  }
}

/** Drops the connection's delivered state; the next connection starts from full rows. */
function restart() {
  close()
  quoteSink?.down()
  for (const sink of [...views.values()]) sink.down()
  void connect()
}

function scheduleChange() {
  if (changeTimer !== undefined || changing) return
  changeTimer = setTimeout(() => { changeTimer = undefined; void sendChange() }, changeDelayMs)
}

async function sendChange() {
  const id = connectionId
  const controller = connection
  if (!id || !controller || changing) return
  const addItems = [...quoteKeys].filter(key => !serverItems.has(key))
  const removeItems = [...serverItems].filter(key => !quoteKeys.has(key))
  const addViews = [...views.keys()].filter(view => !serverViews.has(view))
  const removeViews = [...serverViews].filter(view => !views.has(view))
  if (!addItems.length && !removeItems.length && !addViews.length && !removeViews.length) return
  changing = true
  let again = 0
  if (socket) {
    const ws = socket
    try {
      // Removals first, so the per-address key limit counts the smaller set.
      const removed = removeItems.length || removeViews.length ? await request(ws, 'unsubscribe', removeItems, removeViews) : { ok: true }
      const added = addItems.length || addViews.length ? await request(ws, 'subscribe', addItems, addViews) : { ok: true }
      if (connection !== controller) return
      if (removed.ok) {
        removeItems.forEach(key => serverItems.delete(key))
        removeViews.forEach(view => serverViews.delete(view))
      }
      if (added.ok) {
        addItems.forEach(key => serverItems.add(key))
        addViews.forEach(view => serverViews.add(view))
        const known = addItems.flatMap(key => quoteKeys.has(key) && rows.has(key) ? [rows.get(key) as TabRow] : [])
        if (known.length) quoteSink?.rows(known)
      }
      const failed = [removed, added].filter(reply => !reply.ok)
      if (!failed.length) again = changeDelayMs
      else if (failed.every(reply => reply.code === 'STREAM_SUBSCRIPTION_RATE_LIMIT' || reply.code === 'RATE_LIMIT_EXCEEDED'))
        again = Math.max(changeDelayMs, ...failed.map(reply => (reply.retryAfter ?? 1) * 1000))
      // A closed socket reconnects through connect()'s own backoff with the complete key set.
      else if (!failed.some(reply => reply.code === 'CLOSED')) restart()
    } finally {
      changing = false
      if (again && connection === controller) {
        changeTimer = setTimeout(() => { changeTimer = undefined; void sendChange() }, again)
      }
    }
    return
  }
  try {
    const response = await fetch(`${marketOrigin}/api/v1/stream/${id}/subscriptions`, {
      method: 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addItems, removeItems, addViews, removeViews }),
    })
    void response.body?.cancel().catch(() => {})
    if (connection !== controller) return
    if (response.ok) {
      removeItems.forEach(key => serverItems.delete(key))
      addItems.forEach(key => serverItems.add(key))
      removeViews.forEach(view => serverViews.delete(view))
      addViews.forEach(view => serverViews.add(view))
      // A key added back within the server's retention continues from this row; nothing is resent.
      const known = addItems.flatMap(key => quoteKeys.has(key) && rows.has(key) ? [rows.get(key) as TabRow] : [])
      if (known.length) quoteSink?.rows(known)
      again = changeDelayMs
    } else if (response.status === 429) {
      again = Math.max(changeDelayMs, retryAfterMs(response.headers.get('Retry-After')) ?? 1000)
    } else {
      // Unknown or expired connection, or a limit: reconnect with the complete key set.
      restart()
    }
  } catch {
    if (connection === controller) restart()
  } finally {
    changing = false
    if (again && connection === controller) {
      changeTimer = setTimeout(() => { changeTimer = undefined; void sendChange() }, again)
    }
  }
}

function demandChanged() {
  if (!wanted()) {
    // Screens replace their providers in one commit; close only if nobody joined meanwhile.
    queueMicrotask(() => { if (!wanted()) { close(); stopListening() } })
    return
  }
  startListening()
  // A pending retry keeps its backoff even when another screen joins.
  if (!connection) { if (retry === undefined) void connect(); return }
  if (connectionId) scheduleChange()
}

function onVisibility() {
  if (document.hidden) close()
  else if (wanted()) void connect()
}

// Reload and navigation: release the slot before the page goes away.
function onPageHide() { close() }

function startListening() {
  if (listening) return
  listening = true
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  watchdog = setInterval(() => {
    if (connection && !document.hidden && Date.now() - lastEvent > 25_000) restart()
  }, 5000)
}

function stopListening() {
  if (!listening) return
  listening = false
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onPageHide)
  clearInterval(watchdog)
  failures = 0
}

/** The overseas quote feed's keys. Rows already known to this connection are handed back at once. */
export function setTabQuotes(sink: QuoteSink | undefined, keys: Iterable<string> = []) {
  quoteSink = sink
  const next = new Set(sink ? keys : [])
  const added = [...next].filter(key => !quoteKeys.has(key))
  quoteKeys = next
  if (sink) {
    const known = added.flatMap(key => serverItems.has(key) && rows.has(key) ? [rows.get(key) as TabRow] : [])
    if (known.length && connection) queueMicrotask(() => { if (quoteSink === sink) sink.rows(known.filter(row => quoteKeys.has(row.key))) })
  }
  demandChanged()
}

/** Corrupt input on the consumer side: reconnect for full rows. */
export function resetTabStream() { if (connection) restart() }

export function subscribeTabView(view: string, sink: ViewSink) {
  views.set(view, sink)
  demandChanged()
  return () => {
    if (views.get(view) !== sink) return
    views.delete(view)
    demandChanged()
  }
}
