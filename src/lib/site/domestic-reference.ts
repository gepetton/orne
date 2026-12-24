import { useSyncExternalStore } from 'react'
import { apiOrigin } from '../auth/client'

const lifetimeMs = 60_000
let open = false
let readAt = -Infinity
let reading = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

/** The operator's switch that moves the domestic stocks onto the reference feed. Anything unknown reads as closed. */
export function domesticReferenceOpen(status: unknown): boolean {
  const { capabilities, features } = (status ?? {}) as { capabilities?: Record<string, unknown> | null; features?: Record<string, unknown> | null }
  return capabilities?.domesticReference === 1 && features?.['domestic-reference'] === true
}

async function check() {
  if (!apiOrigin || document.hidden || reading || Date.now() - readAt < lifetimeMs) return
  reading = true
  readAt = Date.now()
  try {
    const response = await fetch(`${apiOrigin}/api/v1/site-status`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) })
    if (!response.ok) { void response.body?.cancel().catch(() => {}); return }
    const next = domesticReferenceOpen(await response.json())
    if (next === open) return
    open = next
    for (const listener of listeners) listener()
  } catch { /* A failed read keeps the last answer. */ } finally { reading = false }
}
const onCheck = () => { void check() }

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

/** Rereads every minute while a screen that shows a domestic stock is open. */
export function useDomesticReferenceOpen(enabled: boolean) {
  const value = useSyncExternalStore(enabled ? subscribe : idle, () => open, () => false)
  return enabled && value
}
