import { useEffect, useState } from 'react'
import { apiOrigin } from '../auth/client'

const lifetimeMs = 60_000
let open = false
let readAt = 0
let reading: Promise<boolean> | undefined

/** Shown only when the server both knows reserved orders and has them open; anything else keeps them hidden. */
export function reservedOrdersOpen(status: unknown): boolean {
  const { capabilities, features } = (status ?? {}) as { capabilities?: Record<string, unknown> | null; features?: Record<string, unknown> | null }
  return capabilities?.reservedOrders === 1 && features?.['reserved-orders'] === true
}

async function readOpen(): Promise<boolean> {
  if (!apiOrigin) return false
  try {
    const response = await fetch(`${apiOrigin}/api/v1/site-status`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) })
    if (response.ok) open = reservedOrdersOpen(await response.json())
    else void response.body?.cancel().catch(() => {})
  } catch { /* A failed reread keeps the last answer; the server still refuses while closed. */ }
  return open
}

function currentOpen() {
  if (!reading || Date.now() - readAt >= lifetimeMs) { readAt = Date.now(); reading = readOpen() }
  return reading
}

/** Rereads while a ticket is on screen, so the operator's switch shows without a reload. */
export function useReservedOrdersOpen(enabled = true) {
  const [value, setValue] = useState(open)
  useEffect(() => {
    if (!enabled) return
    let stopped = false
    const check = () => { if (!document.hidden) void currentOpen().then(next => { if (!stopped) setValue(next) }) }
    check()
    const timer = setInterval(check, lifetimeMs)
    document.addEventListener('visibilitychange', check)
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [enabled])
  return enabled && value
}
