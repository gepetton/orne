import { apiOrigin } from '../../lib/auth/client'
import { subscribeTabChat, type ChatSink } from '../../lib/market/tab-stream'
import { retryAfterMs } from '../../lib/retry-after'
import type { ChatMessage } from './chat-types'

/**
 * One room kept in step with the server while it is on screen.
 *
 * `mine` is the last change number this list includes. A socket frame covers (from, to]: one that
 * starts later than `mine` leaves a gap, which is read from `/changes`; one that asks for a reload
 * replaces the list. Frames that arrive during a read only raise `behind`, and the same read loop
 * then fetches up to it, so nothing is applied out of order. A hidden page drops the subscription.
 */
export type ChatFeedState = { status: 'loading' | 'ready' | 'failed'; messages: ChatMessage[]; hasOlder: boolean; locked: boolean; slowSeconds: number
  /** How many connections follow the room now; null while that is not known. */
  viewers: number | null }
const initial: ChatFeedState = { status: 'loading', messages: [], hasOlder: false, locked: false, slowSeconds: 0, viewers: null }

const olderLimit = 50
// Without a socket the room still opens from REST.
const socketGraceMs = 3000
const busyMs = 2000
const lockedCheckMs = 30_000

type Entry = Record<string, unknown>
type Page = { at: number; locked: boolean; slowSeconds: number; before: number | null; items: Entry[] }
type Changes = { from: number; to: number; reload: boolean; more: boolean; items: Entry[] }

class ChatReadError extends Error {
  code: string
  retryMs: number | undefined
  constructor(code: string, retryMs?: number) { super(code); this.code = code; this.retryMs = retryMs }
}
const closedCodes = new Set(['FEATURE_CLOSED', 'CHAT_DISABLED'])
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
const viewersOf = (frame: Entry) => isNumber(frame.viewers) && frame.viewers >= 0 ? frame.viewers : null

function chatLine(entry: Entry): ChatMessage | null {
  const { id, seq, change, sender, text, data, at } = entry
  const from = sender as ChatMessage['sender'] | null | undefined
  if (typeof id !== 'string' || !isNumber(seq) || !isNumber(change) || typeof text !== 'string' || typeof at !== 'string' || Number.isNaN(Date.parse(at))
    || !from || !['member', 'bot', 'system'].includes(from.kind) || typeof from.id !== 'string' || typeof from.name !== 'string') return null
  return { id, seq, change, sender: { kind: from.kind, id: from.id, name: from.name }, text, data: data ?? null, at }
}

async function read(path: string, signal: AbortSignal): Promise<Entry> {
  const response = await fetch(`${apiOrigin}/api/v1/chat/rooms/main/${path}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) })
  const body = await response.json().catch(() => null) as Entry | null
  if (!response.ok) throw new ChatReadError(typeof body?.code === 'string' ? body.code : 'API_ERROR', retryAfterMs(response.headers.get('Retry-After')))
  if (!body || !Array.isArray(body.items)) throw new ChatReadError('INVALID_CHAT_REPLY')
  return body
}
async function readPage(signal: AbortSignal, before?: number): Promise<Page> {
  const body = await read(`messages${before === undefined ? '' : `?before=${before}&limit=${olderLimit}`}`, signal)
  if (!isNumber(body.at)) throw new ChatReadError('INVALID_CHAT_REPLY')
  return { at: body.at, locked: body.locked === true, slowSeconds: isNumber(body.slowSeconds) ? body.slowSeconds : 0, before: isNumber(body.before) ? body.before : null, items: body.items as Entry[] }
}
function changesOf(body: Entry): Changes | null {
  return isNumber(body.from) && isNumber(body.to) && Array.isArray(body.items)
    ? { from: body.from, to: body.to, reload: body.reload === true, more: body.more === true, items: body.items as Entry[] } : null
}
const pause = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  if (signal.aborted) { resolve(); return }
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }
  const timer = setTimeout(done, ms)
  signal.addEventListener('abort', done)
})

export class ChatFeed {
  private state = initial
  private readonly listeners = new Set<() => void>()
  private readonly onEnded: () => void
  private mine: number | null = null
  // Highest number the server is known to have reached, and the one a reload was asked for.
  private behind = 0
  private reloadTo = 0
  // A new connection may have missed frames, so it asks once even without a known gap.
  private check = false
  private before: number | null = null
  private removed = new Set<string>()
  private run: AbortController | undefined
  private working = false
  private leave: (() => void) | undefined
  private send: ((frame: Record<string, unknown>) => void) | undefined
  private requests = 0
  private subscription = ''

  constructor(onEnded: () => void) { this.onEnded = onEnded }

  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  readonly getState = () => this.state
  private update(patch: Partial<ChatFeedState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener()) }

  /** Follows the room until the returned cleanup runs. */
  readonly start = () => {
    const visibility = () => { if (document.hidden) this.stop(); else this.follow() }
    document.addEventListener('visibilitychange', visibility)
    visibility()
    return () => { document.removeEventListener('visibilitychange', visibility); this.stop() }
  }

  private watched(viewers: number | null) { if (viewers !== this.state.viewers) this.update({ viewers }) }

  private follow() {
    if (this.run || !apiOrigin) return
    const run = new AbortController()
    this.run = run
    this.leave = subscribeTabChat(this.sink)
    void pause(socketGraceMs, run.signal).then(() => { if (!run.signal.aborted && this.mine === null) void this.pump() })
  }
  private stop() {
    this.send?.({ type: 'chat.unsubscribe', id: this.nextId() })
    this.send = undefined
    this.leave?.()
    this.leave = undefined
    this.run?.abort()
    this.run = undefined
    this.working = false
    this.watched(null)
  }
  private end() { this.stop(); this.onEnded() }
  private nextId() { return `c${++this.requests}` }

  private readonly sink: ChatSink = {
    open: send => { this.send = send; this.join() },
    down: () => { this.send = undefined; this.watched(null) },
    frame: (type, frame) => {
      if (type === 'chat.ended') this.end()
      else if (type === 'chat.subscribed') {
        if (frame.re !== this.subscription) return
        this.watched(viewersOf(frame))
        if (isNumber(frame.at)) this.behind = Math.max(this.behind, frame.at)
        if (this.mine !== null) this.check = true
        void this.pump()
      } else if (type === 'error') {
        if (frame.re !== this.subscription) return
        if (closedCodes.has(String(frame.code))) { this.end(); return }
        const run = this.run
        if (run) void pause(busyMs, run.signal).then(() => { if (!run.signal.aborted) this.join() })
      } else if (type === 'chat.viewers' && frame.room === 'main') this.watched(viewersOf(frame))
      else if (type === 'chat.changes' && frame.room === 'main') {
        const changes = changesOf(frame)
        if (changes) this.receive(changes)
      }
    },
  }
  private join() {
    if (!this.send) return
    this.subscription = this.nextId()
    this.send({ type: 'chat.subscribe', id: this.subscription, room: 'main' })
  }

  private receive(changes: Changes) {
    if (this.mine !== null && changes.to <= this.mine) return
    if (this.mine === null || this.working || changes.reload || changes.from > this.mine) {
      this.behind = Math.max(this.behind, changes.to)
      if (changes.reload) this.reloadTo = Math.max(this.reloadTo, changes.to)
      // Before the first list, the subscription reply starts the read.
      if (this.mine !== null) void this.pump()
      return
    }
    this.apply(changes.items, this.mine)
    this.mine = changes.to
  }

  /** Reads until the list has caught up. One loop runs at a time. */
  private async pump() {
    const run = this.run
    if (!run || this.working) return
    this.working = true
    let failures = 0, unanswered = 0
    while (!run.signal.aborted) {
      try {
        if (this.mine === null || this.reloadTo > this.mine) {
          const asked = this.reloadTo
          // Everyone in the room is told to reload at once.
          if (this.mine !== null) await pause(Math.random() * 2000, run.signal)
          if (run.signal.aborted) break
          const page = await readPage(run.signal)
          if (run.signal.aborted) break
          this.removed = new Set()
          this.mine = page.at
          this.before = page.before
          if (this.reloadTo === asked) this.reloadTo = 0
          this.state = { ...this.state, messages: [] }
          this.apply(page.items, -1, { status: 'ready', hasOlder: page.before !== null, locked: page.locked, slowSeconds: page.slowSeconds })
          if (page.locked) this.watchLock(run.signal)
        } else if (this.check || this.behind > this.mine) {
          this.check = false
          const changes = changesOf(await read(`changes?after=${this.mine}`, run.signal))
          if (run.signal.aborted) break
          if (!changes) throw new ChatReadError('INVALID_CHAT_REPLY')
          if (changes.to > this.mine) {
            if (changes.reload || changes.from > this.mine) this.reloadTo = Math.max(this.reloadTo, changes.to)
            else {
              this.apply(changes.items, this.mine)
              this.mine = changes.to
              this.check ||= changes.more
            }
            unanswered = 0
          } else if (this.behind > this.mine) {
            // The announced change is not readable yet; give up on it after a few tries.
            if (++unanswered >= 3) this.behind = this.mine
            else await pause(busyMs, run.signal)
          }
        } else break
        failures = 0
      } catch (error) {
        if (run.signal.aborted) break
        const known = error instanceof ChatReadError ? error : undefined
        if (known && closedCodes.has(known.code)) { this.end(); return }
        if (this.mine === null) this.update({ status: 'failed' })
        else this.check = true
        await pause(Math.max(known?.retryMs ?? 0, Math.min(30_000, busyMs * 2 ** Math.min(failures++, 4))), run.signal)
      }
    }
    if (this.run === run) this.working = false
  }

  /** A paused room sends nothing when it resumes, so its flag is read again now and then. */
  private lockWatch: AbortSignal | undefined
  private watchLock(signal: AbortSignal) {
    if (this.lockWatch === signal) return
    this.lockWatch = signal
    void (async () => {
      while (!signal.aborted && this.state.locked) {
        await pause(lockedCheckMs, signal)
        if (signal.aborted) break
        const page = await readPage(signal).catch(() => null)
        if (page && !signal.aborted) this.update({ locked: page.locked, slowSeconds: page.slowSeconds })
      }
      if (this.lockWatch === signal) this.lockWatch = undefined
    })()
  }
  readonly markLocked = () => { this.update({ locked: true }); if (this.run) this.watchLock(this.run.signal) }

  private apply(entries: Entry[], after: number, patch: Partial<ChatFeedState> = {}) {
    const lines = new Map(this.state.messages.map(message => [message.id, message]))
    for (const entry of entries) {
      if (typeof entry.id !== 'string' || !isNumber(entry.change) || entry.change <= after) continue
      if (entry.status === 'removed') { this.removed.add(entry.id); lines.delete(entry.id); continue }
      const line = entry.status === 'visible' ? chatLine(entry) : null
      // A slower reply must not bring back a removed line or an older wording.
      if (!line || this.removed.has(line.id) || (lines.get(line.id)?.change ?? -1) > line.change) continue
      lines.set(line.id, line)
    }
    this.update({ ...patch, messages: [...lines.values()].sort((one, other) => one.seq - other.seq) })
  }

  /** The server's own answer to a posted line. It does not move `mine`: the socket sends the line again. */
  readonly posted = (entry: Entry) => this.apply([entry], -1)
  readonly forget = (id: string) => { this.removed.add(id); this.update({ messages: this.state.messages.filter(message => message.id !== id) }) }

  readonly older = async () => {
    const run = this.run, before = this.before
    if (!run || before === null) return
    try {
      const page = await readPage(run.signal, before)
      // A reload meanwhile started the list over.
      if (run.signal.aborted || this.before !== before) return
      this.before = page.before
      this.apply(page.items, -1, { hasOlder: page.before !== null })
    } catch { /* The button stays for another try. */ }
  }
}
