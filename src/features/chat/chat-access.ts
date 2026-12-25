import { useSyncExternalStore } from 'react'
import { chatAreaOpen } from '../../lib/site/chat-area'
import { rereadSiteStatus, watchSiteStatus } from '../../lib/site/shared-status'
import { useSiteAreas } from '../../lib/site/use-site-features'

/** `open`: the room is shown at all. `writable`: member features, which writing needs, are open too. */
export type ChatAccess = { open: boolean; writable: boolean }
const unknown = { open: false, writable: false, known: false }
const closed: ChatAccess = { open: false, writable: false }
// After the server ended the room its status can still read open for a moment.
const endedMs = 5_000
// Undefined until the first read; the page's own status answers meanwhile.
let access: ChatAccess | undefined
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

/** The server closed the room while it was on screen. */
export function chatEnded() {
  change(closed)
  rereadSiteStatus(endedMs)
}

let leave: (() => void) | undefined
function subscribe(listener: () => void) {
  listeners.add(listener)
  // A failed read keeps the last answer.
  leave ??= watchSiteStatus({ status: status => change(chatAccess(status)) })
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    leave?.()
    leave = undefined
  }
}
const idle = () => () => {}

/** `known` stays false until the first answer. */
export function useChatAccess(enabled = true): ChatAccess & { known: boolean } {
  const value = useSyncExternalStore(enabled ? subscribe : idle, () => access)
  const { chat, features } = useSiteAreas()
  if (!enabled) return unknown
  if (value) return { ...value, known: true }
  return chat === undefined ? unknown : { open: chat, writable: chat && features.account, known: true }
}
