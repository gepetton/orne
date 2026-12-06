import { retryAfterMs } from '../retry-after'
import { marketOrigin } from './http'

/**
 * One public display stream per tab (`/api/v1/stream`), used only where the API advertises the
 * `unifiedStream` capability. Overseas reference rows arrive as full rows and then field patches;
 * domestic views carry the same frames as their dedicated stream. Display only.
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

let quoteSink: QuoteSink | undefined
let quoteKeys = new Set<string>()
const views = new Map<string, ViewSink>()
let connection: AbortController | undefined
let connectionId: string | undefined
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

function receive(type: string, data: string) {
  lastEvent = Date.now()
  if (type === 'heartbeat') return
  const packet: unknown = JSON.parse(data)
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
        receive(type, fields.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n'))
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
  serverItems = new Set(quoteKeys)
  serverViews = new Set(views.keys())
  lastEvent = Date.now()
  const query = new URLSearchParams()
  serverItems.forEach(key => query.append('item', key))
  serverViews.forEach(view => query.append('view', view))
  try {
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
        const backoff = Math.min(30_000, 3000 * 2 ** Math.min(failures++, 3)) + Math.random() * 500
        retry = setTimeout(() => { void connect() }, Math.max(backoff, pausedUntil - Date.now()))
      }
    }
  }
}

function close() {
  clearTimeout(retry); retry = undefined
  clearTimeout(changeTimer); changeTimer = undefined
  const current = connection
  const id = connectionId
  connection = undefined
  connectionId = undefined
  current?.abort()
  if (current && id) release(id)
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
