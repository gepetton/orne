import { useSyncExternalStore } from 'react'
import { apiOrigin } from '../auth/client'

/** `status` gets every answer. `failed` hears of a read without one; what was known then stays known. */
type Watcher = { status: (status: unknown) => void; failed?: () => void }
const lifetimeMs = 60_000
let last: { status: unknown } | undefined
let nextAt = -Infinity
let reading = false
let timer: ReturnType<typeof setTimeout> | undefined
const watchers = new Set<Watcher>()

async function read() {
  reading = true
  nextAt = Date.now() + lifetimeMs
  try {
    const response = await fetch(`${apiOrigin}/api/v1/site-status`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) })
    if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new Error('SITE_STATUS_UNREAD') }
    const status: unknown = await response.json()
    last = { status }
    for (const watcher of [...watchers]) watcher.status(status)
  } catch {
    last = undefined
    for (const watcher of [...watchers]) watcher.failed?.()
  } finally { reading = false }
}
function check() {
  if (apiOrigin && !document.hidden && !reading && Date.now() >= nextAt) void read()
  clearTimeout(timer)
  // A hidden page reads again when it is shown.
  timer = setTimeout(check, Math.max(document.hidden ? lifetimeMs : 0, nextAt - Date.now(), 100))
}

/** One read a minute for every part of the page that asks. A part that joins later gets the answer there is. */
export function watchSiteStatus(watcher: Watcher) {
  if (!watchers.size) document.addEventListener('visibilitychange', check)
  watchers.add(watcher)
  if (last && Date.now() < nextAt) watcher.status(last.status)
  check()
  return () => {
    watchers.delete(watcher)
    if (watchers.size) return
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', check)
  }
}
/** The server just answered otherwise than the last status, so that one counts no more. */
export function rereadSiteStatus(afterMs: number) {
  last = undefined
  nextAt = Date.now() + afterMs
  if (watchers.size) check()
}

/** A switch of the operator as a hook. It reads as closed until an answer opens it, and a failed read keeps it. */
export function siteSwitch(isOpen: (status: unknown) => boolean) {
  let open = false
  const listeners = new Set<() => void>()
  let leave: (() => void) | undefined
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    leave ??= watchSiteStatus({ status: status => {
      const next = isOpen(status)
      if (next === open) return
      open = next
      for (const each of listeners) each()
    } })
    return () => {
      listeners.delete(listener)
      if (listeners.size) return
      leave?.()
      leave = undefined
    }
  }
  const idle = () => () => {}
  return function useSwitch(enabled = true) {
    const value = useSyncExternalStore(enabled ? subscribe : idle, () => open, () => false)
    return enabled && value
  }
}
