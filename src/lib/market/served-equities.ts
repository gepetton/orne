import { useSyncExternalStore } from 'react'
import { marketGet } from './http'
import { isDomesticEquity, optionalEquities, optionalInstrument, type OptionalEquity } from './optional-equities'
import { exampleInstrument } from './stock-example'

type Served = { known: boolean; equities: readonly OptionalEquity[] }
const none: Served = { known: false, equities: [] }
const lifetimeMs = 60_000, retryMs = 15_000
let served = none
let nextAt = 0
let reading = false
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function publish(equities: readonly OptionalEquity[]) {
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
    publish(optionalEquities.filter(asset => ids.has(optionalInstrument(asset)) || exampleInstrument(asset.id)))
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

/** Puts them behind the other companies: the Korean ones ahead of the ETFs, the others behind Amazon. */
export function withServed<T extends { id: string }>(assets: readonly T[], equities: readonly OptionalEquity[]): (T | OptionalEquity)[] {
  return assets.flatMap((asset): (T | OptionalEquity)[] => asset.id === 'samsung-electro-mechanics' ? [asset, ...equities.filter(isDomesticEquity)]
    : asset.id === 'demo-amzn-usdc' ? [asset, ...equities.filter(equity => !isDomesticEquity(equity))] : [asset])
}
