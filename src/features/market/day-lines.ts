import { useSyncExternalStore } from 'react'
import { marketBinding, marketGet } from '../../lib/market/api'
import { MarketRateLimitError } from '../../lib/market/http'

/** Hourly prices of the last 24 hours, oldest first; `null` where nothing was recorded. */
export type DayLinePoints = readonly (number | null)[]
type Reply = { asOf: string; stepMinutes: number; lines: Record<string, (string | null)[]> }

const lifetimeMs = 60_000, checkMs = 15_000
const none: DayLinePoints = []
let lines: ReadonlyMap<string, DayLinePoints> = new Map()
let nextAt = 0
let reading = false
// Whether the server has said which lines it has. One that does not know the address (404) has none and is not asked again.
let answered = false, ended = false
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
    answered = true
  } catch (error) {
    // The lines already drawn stay.
    nextAt = error instanceof MarketRateLimitError ? error.retryAt : Date.now() + lifetimeMs
    if (error instanceof Error && error.message === 'API_404') answered = ended = true
  } finally { reading = false }
  listeners.forEach(listener => listener())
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

/** Every line comes in one answer, read once a minute while a screen draws one. `undefined` until the server has answered. */
export function useDayLine(id: string): DayLinePoints | undefined {
  return useSyncExternalStore(subscribe, () => lines.get(marketBinding(id)?.instrumentId ?? '') ?? (answered ? none : undefined))
}
