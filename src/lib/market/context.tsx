import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { readLiveQuote, unavailableQuote, marketBinding, comparisonDay, keptOnFailure, pastDelay, type LiveQuote } from './api'
import { MarketContext, MarketQuoteStore } from './state'
import { holdStore } from './held-quotes'
import { MarketRateLimitError } from './http'
import { subscribeMarketQuotes } from './stream'
import { domesticMarketInstrument } from './domestic-stock-quotes'
import { subscribeDomesticKrwSnapshot, subscribeDomesticKrwStream } from './domestic-stock-stream'
import { createFeedSwitch } from './feed-switch'
import { useDomesticReferenceOpen } from '../site/domestic-reference'
import { QuoteVisibility, QuoteVisibilityContext } from './visible-quotes'
/** Stores new quotes. A row that only aged keeps the last value, unless the server says itself what to show. */
function publishQuotes(store: MarketQuoteStore, quotes: Record<string, LiveQuote>) {
  const updates = { ...quotes }
  for (const [id, quote] of Object.entries(quotes)) {
    // A server display bundle is authoritative, including an explicitly unavailable comparison.
    if (quote.delayed && quote.displayComparisonProvided) continue
    const last = store.get(id)
    // So is every row with `pricing`, and a price converted another way is never carried over.
    if (quote.pricing || last.pricing) { updates[id] = keptOnFailure(last, quote); continue }
    const agingOnly = quote.symbol && quote.reasons.length > 0
      && quote.reasons.every(reason => ['INPUT_TIME_SKEW', 'STALE_INPUT', 'AGING_INPUT'].includes(reason))
    if ((quote.value === null || quote.delayed) && agingOnly && last.value != null && last.currency === quote.currency && last.symbol === quote.symbol) {
      const sameBasis = !!last.comparisonIdentity && last.comparisonIdentity === quote.comparisonIdentity
        && !!last.comparisonTimeZone && last.comparisonTimeZone === quote.comparisonTimeZone
        && last.comparisonDay === comparisonDay(last.comparisonTimeZone)
      const complete = last.absolute !== null && last.percent !== null
      // Never attach an old change to a different display price.
      const retained = sameBasis && complete ? last : { ...quote, value: quote.value ?? last.value, asOf: quote.value === null ? last.asOf : quote.asOf, absolute: null, percent: null }
      updates[id] = { ...retained, delayed: true, status: 'delayed', reasons: quote.reasons, displayExpiresAt: undefined }
    }
  }
  store.publish(updates)
}

type DomesticItem = { id: string; instrument: string }
/** The domestic stocks of a screen: their own display feed, or the reference feed every other stock uses. */
function domesticFeeds(items: DomesticItem[], detail: boolean, publish: (quotes: Record<string, LiveQuote>) => void) {
  const ids = items.map(item => item.id)
  return createFeedSwitch(ids, {
    display(update) {
      const forAssets = (quotes: Record<string, LiveQuote>) =>
        update(Object.fromEntries(items.flatMap(({ id, instrument }) => quotes[instrument] ? [[id, quotes[instrument]]] : [])))
      let stopFallback: (() => void) | undefined
      const stop = subscribeDomesticKrwStream(forAssets, active => {
        if (!active) { stopFallback?.(); stopFallback = undefined; return }
        // The in-memory JSON list, polled until the display socket serves the view again.
        stopFallback ??= subscribeDomesticKrwSnapshot(forAssets)
      }, detail ? items[0]?.instrument : undefined)
      return () => { stop(); stopFallback?.() }
    },
    reference: update => subscribeMarketQuotes(ids, quotes =>
      update(Object.fromEntries(Object.entries(quotes).map(([id, quote]) => [id, { ...quote, referenceFeed: true as const }])))),
  }, publish)
}

/**
 * `lazy` is for lists: an overseas key rides the tab stream only while its quote is near the
 * viewport. Detail, order and holding screens keep the default and receive every key.
 */
export function MarketDataProvider({ ids, children, includeKrw = false, marketDisplay = false, lazy = false }: { ids: string[]; children: ReactNode; includeKrw?: boolean; marketDisplay?: boolean | 'detail'; lazy?: boolean }) {
  const idSignature = [...new Set(ids)].sort().join(',')
  // A new subscription scope starts empty, even when the same symbol appears in both.
  const scope = useMemo(() => {
    const ids = idSignature.split(',').filter(Boolean)
    const domestic = marketDisplay ? ids.flatMap(id => {
      const instrument = domesticMarketInstrument(id)
      return instrument ? [{ id, instrument }] : []
    }) : []
    return { ids, includeKrw, marketDisplay, domestic, store: new MarketQuoteStore() }
  }, [idSignature, includeKrw, marketDisplay])
  const { store } = scope
  useEffect(() => holdStore(store), [store])
  const visibility = useMemo(() => lazy ? new QuoteVisibility(id => store.consumes(id)) : undefined, [lazy, store])
  useEffect(() => () => visibility?.dispose(), [visibility])
  const byReference = useDomesticReferenceOpen(scope.domestic.length > 0)
  const domesticFeed = useRef<ReturnType<typeof domesticFeeds>>(undefined)
  useEffect(() => {
    if (!scope.domestic.length) return
    const feed = domesticFeeds(scope.domestic, scope.marketDisplay === 'detail', quotes => publishQuotes(scope.store, quotes))
    domesticFeed.current = feed
    return () => { feed.stop(); if (domesticFeed.current === feed) domesticFeed.current = undefined }
  }, [scope])
  useEffect(() => { domesticFeed.current?.choose(byReference ? 'reference' : 'display') }, [scope, byReference])
  useEffect(() => {
    const controller = new AbortController()
    const { ids: all, includeKrw, domestic } = scope
    const requested = all.filter(id => !marketBinding(id))
    const publish = (quotes: Record<string, LiveQuote>) => { if (!controller.signal.aborted) publishQuotes(store, quotes) }
    const marketIds = all.filter(id => marketBinding(id) && !domestic.some(item => item.id === id))
    const stopDemand = visibility ? store.listenDemand(() => visibility.onChange()) : undefined
    const unsubscribe = marketIds.length ? subscribeMarketQuotes(marketIds, publish, includeKrw, visibility) : () => {}
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    const nextRead = new Map<string, number>()
    async function refresh(onForeground = false) {
      if (running || controller.signal.aborted) return
      clearTimeout(timer)
      if (document.hidden) return
      const due = requested.filter(id => onForeground || (nextRead.get(id) ?? 0) <= Date.now())
      running = true
      let cursor = 0
      const quotes: Record<string, LiveQuote> = {}
      await Promise.all(Array.from({ length: Math.min(4, due.length) }, async () => {
        while (cursor < due.length && !controller.signal.aborted) {
          const id = due[cursor++]
          if (id === undefined) break
          let next = Date.now() + 300000
          try { quotes[id] = await readLiveQuote(id, controller.signal) }
          catch (error) {
            if (error instanceof MarketRateLimitError) {
              next = Math.max(Date.now() + 1000, error.retryAt)
              const last = store.get(id)
              if (last.status === 'loading' || (last.displayExpiresAt && Date.parse(last.displayExpiresAt) <= Date.now())) {
                quotes[id] = unavailableQuote('unavailable')
              }
            } else {
              quotes[id] = unavailableQuote('error')
            }
          }
          nextRead.set(id, next)
        }
      }))
      running = false
      if (controller.signal.aborted) return
      publish(quotes)
      if (!document.hidden && nextRead.size) {
        const delay = Math.min(...nextRead.values()) - Date.now()
        timer = setTimeout(() => { void refresh() }, Math.min(2_147_483_647, Math.max(0, delay)))
      }
    }
    const onVisibility = () => { if (!document.hidden && requested.length) void refresh(true); else clearTimeout(timer) }
    document.addEventListener('visibilitychange', onVisibility)
    if (requested.length) void refresh()
    return () => {
      stopDemand?.()
      unsubscribe(); controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [scope, store, visibility])
  useEffect(() => {
    const timer = setInterval(() => {
      const updates: Record<string, LiveQuote> = {}
      for (const [id, quote] of store.entries()) {
        const crossedBoundary = !quote.pricing && quote.comparisonTimeZone && quote.comparisonDay !== comparisonDay(quote.comparisonTimeZone)
          && (quote.absolute !== null || quote.percent !== null)
        const aged = quote.value !== null && !quote.delayed && quote.symbol && quote.asOf && Date.now() - Date.parse(quote.asOf) > 60000
        const expired = pastDelay(quote)
        if (crossedBoundary || aged || expired) {
          updates[id] = { ...quote, ...(crossedBoundary ? { absolute: null, percent: null } : {}), ...(aged ? { status: 'delayed', delayed: true, displayExpiresAt: undefined } : {}), ...(expired ? { lastValue: true, displayExpiresAt: undefined } : {}) }
        }
      }
      store.publish(updates)
    }, 1000)
    return () => clearInterval(timer)
  }, [store])
  return <MarketContext.Provider value={store}><QuoteVisibilityContext.Provider value={visibility}>{children}</QuoteVisibilityContext.Provider></MarketContext.Provider>
}
