import { useSyncExternalStore } from 'react'
import { bitgetEquities, bitgetInstrument, type BitgetEquity } from './bitget-equities'
import { marketGet } from './http'

type Served = { known: boolean; equities: readonly BitgetEquity[] }
const none: Served = { known: false, equities: [] }
const lifetimeMs = 60_000, retryMs = 15_000
let served = none
let nextAt = 0
let reading = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function publish(equities: readonly BitgetEquity[]) {
  if (served.known && served.equities.length === equities.length && equities.every((asset, index) => asset === served.equities[index])) return
  served = { known: true, equities }
  for (const listener of listeners) listener()
}
async function check() {
  if (document.hidden || reading || Date.now() < nextAt) return
  reading = true
  try {
    const { items } = await marketGet<{ items: { id: string }[] }>('/instruments', new AbortController().signal)
    const ids = new Set(items.map(item => item.id))
    nextAt = Date.now() + lifetimeMs
    publish(bitgetEquities.filter(asset => ids.has(bitgetInstrument(asset))))
  } catch {
    // A failed read keeps the last answer; without one, nothing is listed.
    nextAt = Date.now() + retryMs
    if (!served.known) publish([])
  } finally { reading = false }
}
const onCheck = () => { void check() }

function subscribe(listener: () => void) {
  listeners.add(listener)
  onCheck()
  if (timer === undefined) {
    timer = setInterval(onCheck, retryMs)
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

/** The stocks the server lists right now, reread every minute while a screen uses them. `known` is false until the first answer. */
export function useServedEquities(enabled = true): Served {
  return useSyncExternalStore(enabled ? subscribe : idle, () => enabled ? served : none, () => none)
}

/** Puts them behind the other Korean companies, ahead of the ETFs. */
export function withServed<T extends { id: string }>(assets: readonly T[], equities: readonly BitgetEquity[]): (T | BitgetEquity)[] {
  const at = assets.findIndex(asset => asset.id === 'samsung-electro-mechanics') + 1
  return at ? [...assets.slice(0, at), ...equities, ...assets.slice(at)] : [...assets]
}
