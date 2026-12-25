import { useSyncExternalStore } from 'react'
import { marketBinding, marketGet } from '../../lib/market/api'

/** Hourly prices of the last 24 hours, oldest first; `null` where nothing was recorded. */
export type DayLinePoints = readonly (number | null)[]
type Reply = { asOf: string; stepMinutes: number; lines: Record<string, (string | null)[]> }

const lifetimeMs = 60_000, checkMs = 15_000
const none: DayLinePoints = []
let lines: ReadonlyMap<string, DayLinePoints> = new Map()
let nextAt = 0
let reading = false
// The server without this answer, or one that failed, is not asked again on this page.
let ended = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()
const point = (value: string | null) => { const number = value === null ? Number.NaN : Number(value); return Number.isFinite(number) ? number : null }

async function check() {
  if (ended || reading || document.hidden || Date.now() < nextAt) return
  reading = true
  try {
    const reply = await marketGet<Reply>('/market-display/day-lines', new AbortController().signal)
    lines = new Map(Object.entries(reply.lines).map(([id, values]) => [id, values.map(point)]))
    nextAt = Date.now() + lifetimeMs
    listeners.forEach(listener => listener())
  } catch { ended = true } finally { reading = false }
}
const onCheck = () => { void check() }
function subscribe(listener: () => void) {
  listeners.add(listener)
  onCheck()
  if (timer === undefined) {
    timer = setInterval(onCheck, checkMs)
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

/** Every line comes in one answer, read once a minute while a screen draws one. */
export function useDayLine(id: string): DayLinePoints {
  return useSyncExternalStore(subscribe, () => lines.get(marketBinding(id)?.instrumentId ?? '') ?? none)
}
