import { useEffect, useMemo, type ReactNode } from 'react'
import { readLiveQuote, unavailableQuote, marketBinding, comparisonDay, type LiveQuote } from './api'
import { MarketContext, MarketQuoteStore } from './state'
import { MarketRateLimitError } from './http'
import { subscribeMarketQuotes } from './stream'
import { domesticMarketInstrument } from './domestic-stock-quotes'
import { subscribeDomesticKrwSnapshot, subscribeDomesticKrwStream, subscribeDomesticStockStream } from './domestic-stock-stream'
import { hyperliquidDomesticSource } from './domestic-stock-view-format'
import { QuoteVisibility, QuoteVisibilityContext } from './visible-quotes'
/**
 * `lazy` is for lists: an overseas key rides the tab stream only while its quote is near the
 * viewport. Detail, order and holding screens keep the default and receive every key.
 */
export function MarketDataProvider({ ids, children, includeKrw = false, marketDisplay = false, lazy = false }: { ids: string[]; children: ReactNode; includeKrw?: boolean; marketDisplay?: boolean | 'detail'; lazy?: boolean }) {
  const idSignature = [...new Set(ids)].sort().join(',')
  // A new subscription scope starts empty, even when the same symbol appears in both.
  const scope = useMemo(() => ({
    ids: idSignature.split(',').filter(Boolean), includeKrw, marketDisplay, store: new MarketQuoteStore(),
  }), [idSignature, includeKrw, marketDisplay])
  const { store } = scope
  const visibility = useMemo(() => lazy ? new QuoteVisibility(id => store.consumes(id)) : undefined, [lazy, store])
  useEffect(() => () => visibility?.dispose(), [visibility])
  useEffect(() => {
    const controller = new AbortController()
    const { ids: all, includeKrw, marketDisplay } = scope
    const requested = all.filter(id => !marketBinding(id))
    const publish = (quotes: Record<string, LiveQuote>) => {
      if (controller.signal.aborted) return
      const updates = { ...quotes }
      for (const [id, quote] of Object.entries(quotes)) {
        // A server display bundle is authoritative, including an explicitly unavailable comparison.
        if (quote.delayed && quote.displayComparisonProvided) continue
        const last = store.get(id)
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
    const domestic = marketDisplay ? all.flatMap(id => {
      const instrument = domesticMarketInstrument(id)
      return instrument ? [{ id, instrument }] : []
    }) : []
    const marketIds = all.filter(id => marketBinding(id) && !domestic.some(item => item.id === id))
    const forAssets = (quotes: Record<string, LiveQuote>, assets = domestic) => {
      const update = Object.fromEntries(assets.flatMap(({ id, instrument }) => quotes[instrument] ? [[id, quotes[instrument]]] : []))
      if (Object.keys(update).length) publish(update)
    }
    const streamed = domestic.filter(({ instrument }) => hyperliquidDomesticSource(instrument))
    const polled = domestic.filter(item => !streamed.includes(item))
    let stopFallback: (() => void) | undefined
    const fallback = (active: boolean) => {
      if (!active) { stopFallback?.(); stopFallback = undefined; return }
      if (stopFallback) return
      // The in-memory JSON list, polled until the display stream serves the view again.
      const stopPoll = polled.length ? subscribeDomesticKrwSnapshot(quotes => forAssets(quotes, polled)) : undefined
      const stopStream = streamed.length ? subscribeDomesticStockStream(quotes => forAssets(quotes, streamed)) : undefined
      stopFallback = () => { stopPoll?.(); stopStream?.() }
    }
    const stopUnified = domestic.length
      ? subscribeDomesticKrwStream(quotes => forAssets(quotes), fallback, marketDisplay === 'detail' ? domestic[0]?.instrument : undefined)
      : undefined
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
      stopUnified?.(); stopFallback?.(); unsubscribe(); controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [scope, store, visibility])
  useEffect(() => {
    const timer = setInterval(() => {
      const updates: Record<string, LiveQuote> = {}
      for (const [id, quote] of store.entries()) {
        const crossedBoundary = quote.comparisonTimeZone && quote.comparisonDay !== comparisonDay(quote.comparisonTimeZone)
          && (quote.absolute !== null || quote.percent !== null)
        const aged = quote.value !== null && !quote.delayed && quote.symbol && quote.asOf && Date.now() - Date.parse(quote.asOf) > 60000
        if (crossedBoundary || aged) {
          updates[id] = { ...quote, ...(crossedBoundary ? { absolute: null, percent: null } : {}), ...(aged ? { status: 'delayed', delayed: true, displayExpiresAt: undefined } : {}) }
        }
      }
      store.publish(updates)
    }, 1000)
    return () => clearInterval(timer)
  }, [store])
  return <MarketContext.Provider value={store}><QuoteVisibilityContext.Provider value={visibility}>{children}</QuoteVisibilityContext.Provider></MarketContext.Provider>
}
