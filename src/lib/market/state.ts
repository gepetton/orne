import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import { unavailableQuote, type LiveQuote } from './api'

const loadingQuote = unavailableQuote()
type Listener = () => void

export class MarketQuoteStore {
  private quotes = new Map<string, LiveQuote>()
  private listeners = new Map<string, Set<Listener>>()
  private onDemand: () => void = () => {}

  get(id: string) { return this.quotes.get(id) ?? loadingQuote }
  entries() { return this.quotes.entries() }
  consumes(id: string) { return this.listeners.has(id) }
  /** Called when a quote gains its first reader or loses its last one. */
  listenDemand(listener: () => void) {
    this.onDemand = listener
    return () => { if (this.onDemand === listener) this.onDemand = () => {} }
  }

  publish(updates: Record<string, LiveQuote>) {
    const affected = new Set<Listener>()
    for (const [id, quote] of Object.entries(updates)) {
      if (this.quotes.get(id) === quote) continue
      this.quotes.set(id, quote)
      this.listeners.get(id)?.forEach(listener => affected.add(listener))
    }
    // Publish the whole packet before any subscriber reads a snapshot.
    affected.forEach(notify => notify())
  }

  subscribe(id: string, listener: Listener) {
    let group = this.listeners.get(id)
    if (!group) {
      group = new Set()
      this.listeners.set(id, group)
      this.onDemand()
    }
    group.add(listener)
    return () => {
      group.delete(listener)
      if (!group.size && this.listeners.get(id) === group) {
        this.listeners.delete(id)
        this.onDemand()
      }
    }
  }
}

export const MarketContext = createContext(new MarketQuoteStore())

export function useLiveQuote(id: string, currency?: 'KRW') {
  const store = useContext(MarketContext)
  const key = currency ? `${id}|${currency}` : id
  const subscribe = useCallback((listener: Listener) => store.subscribe(key, listener), [store, key])
  const snapshot = useCallback(() => store.get(key), [store, key])
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
