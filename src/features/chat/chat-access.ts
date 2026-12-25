import { useSyncExternalStore } from 'react'
import { apiOrigin } from '../../lib/auth/client'
import { chatAreaOpen } from '../../lib/site/chat-area'
import { useSiteAreas } from '../../lib/site/use-site-features'

/** `open`: the room is shown at all. `writable`: member features, which writing needs, are open too. */
export type ChatAccess = { open: boolean; writable: boolean }
const closed: ChatAccess = { open: false, writable: false }
const lifetimeMs = 60_000
// After the server ended the room its status can still read open for a moment.
const endedMs = 5_000
// Undefined until the first read; the page's own status answers meanwhile.
let access: ChatAccess | undefined
let readAt = -Infinity
let reading = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function chatAccess(status: unknown): ChatAccess {
  const { features } = (status ?? {}) as { features?: Record<string, unknown> | null }
  const open = chatAreaOpen(status)
  return { open, writable: open && features?.account !== false }
}

function change(next: ChatAccess) {
  if (access && next.open === access.open && next.writable === access.writable) return
  access = next
  listeners.forEach(listener => listener())
}
async function check() {
  if (!apiOrigin || document.hidden || reading || Date.now() - readAt < lifetimeMs) return
  reading = true
  readAt = Date.now()
  try {
    const response = await fetch(`${apiOrigin}/api/v1/site-status`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) })
    if (response.ok) change(chatAccess(await response.json()))
    else void response.body?.cancel().catch(() => {})
  } catch { /* A failed read keeps the last answer. */ } finally { reading = false }
}
const onCheck = () => { void check() }

/** The server closed the room while it was on screen. */
export function chatEnded() {
  change(closed)
  readAt = Date.now() - lifetimeMs + endedMs
  setTimeout(() => { if (listeners.size) onCheck() }, endedMs + 50)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  onCheck()
  if (timer === undefined) {
    timer = setInterval(onCheck, lifetimeMs)
    document.addEventListener('visibilitychange', onCheck)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    clearInterval(timer)
    timer = undefined
    document.removeEventListener('visibilitychange', onCheck)
  }
}
const idle = () => () => {}

export function useChatAccess(enabled = true): ChatAccess {
  const value = useSyncExternalStore(enabled ? subscribe : idle, () => access)
  const { chat, features } = useSiteAreas()
  if (!enabled) return closed
  return value ?? (chat ? { open: true, writable: features.account } : closed)
}
