import { useLayoutEffect, useRef } from 'react'
import { KrwEquivalent } from './KrwEquivalent'
import { currencyLabel } from '../../lib/currency'
import { QuoteSkeleton } from '../../shared/ui/QuoteSkeleton'
import { AnimatedMarketPrice } from './AnimatedMarketPrice'
import { useLiveQuote } from '../../lib/market/state'
import { liveChange, marketPriceDecimals } from '../../lib/market/api'
import { useQuoteViewport } from '../../lib/market/visible-quotes'
export function LiveMarketQuote({ id, compact = false, summary = false, fitCard = false, animatePrice = true, showComparison = false, showKrw = false }: { id: string; compact?: boolean; summary?: boolean; fitCard?: boolean; animatePrice?: boolean; showComparison?: boolean; showKrw?: boolean }) {
  const quote = useLiveQuote(id)
  const isCompact = compact || summary
  const value = quote.value
  const missing = value === null
  const decimals = marketPriceDecimals(id, quote.currency)
  const row = useRef<HTMLSpanElement>(null)
  useQuoteViewport(id, row)
  useLayoutEffect(() => {
    const element = row.current
    if (!fitCard || missing || !element) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    let observer: ResizeObserver | undefined
    let contents: MutationObserver | undefined
    let frame = 0
    const fit = () => {
      element.style.removeProperty('--quote-scale')
      const width = element.getBoundingClientRect().width
      const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0
      const price = element.firstElementChild
      const priceWidth = price?.getBoundingClientRect().width ?? 0
      const changeWidth = element.lastElementChild === price ? 0 : element.lastElementChild?.getBoundingClientRect().width ?? 0
      const available = width - gap - changeWidth - 1
      if (price && available > 0 && priceWidth > 0) {
        let upper = Math.min(1000, Math.floor(available / priceWidth * 1000))
        const setScale = (scale: number) => element.style.setProperty('--quote-scale', String(scale / 1000))
        setScale(upper)
        if (upper === 1000 || price.getBoundingClientRect().width <= available) return
        // Font rounding can make the proportional estimate wider than the row.
        let lower = 0
        while (upper - lower > 1) {
          const trial = Math.floor((lower + upper) / 2)
          setScale(trial)
          if (price.getBoundingClientRect().width <= available) lower = trial
          else upper = trial
        }
        setScale(lower)
      }
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit) }
    const stopFitting = () => {
      observer?.disconnect()
      observer = undefined
      contents?.disconnect()
      contents = undefined
      cancelAnimationFrame(frame)
      element.style.removeProperty('--quote-scale')
    }
    const syncFitting = () => {
      if (!desktop.matches) {
        stopFitting()
        return
      }
      const desktopObserver = new ResizeObserver(schedule)
      observer = desktopObserver
      desktopObserver.observe(element)
      Array.from(element.children).forEach(child => desktopObserver.observe(child))
      // A change amount can mount after the price (a late comparison or a recovered stream row).
      // The row keeps its width then, so refit when its children change.
      contents?.disconnect()
      contents = new MutationObserver(() => {
        Array.from(element.children).forEach(child => desktopObserver.observe(child))
        schedule()
      })
      contents.observe(element, { childList: true })
      fit()
    }
    desktop.addEventListener('change', syncFitting)
    syncFitting()
    return () => {
      desktop.removeEventListener('change', syncFitting)
      stopFitting()
    }
  }, [fitCard, missing, quote.delayed])
  const change = quote.displayChange === undefined ? quote.percent : quote.displayChange
  const formattedChange = liveChange(change, quote.changeUnit ?? '%')
  const pairedChange = !summary && change !== null && (quote.changeUnit ?? '%') === '%'
  const direction = quote.neutral || change === null ? '' : formattedChange.startsWith('+') ? 'market-up' : formattedChange.startsWith('-') ? 'market-down' : ''
  return <span ref={row} className={isCompact ? 'market-headline-quote' : 'market-featured-quote'} data-live-quote={id} data-live-status={quote.status}>
    {missing ? <QuoteSkeleton status={quote.status} compact={summary} /> : <>
    <span className={isCompact ? 'market-headline-value numerals' : 'market-featured-value numerals'}>{!summary && quote.currency === 'USD' && <small>$</small>}<AnimatedMarketPrice key={`${id}:${quote.currency}`} value={value} decimals={decimals} animated={animatePrice} list={!showComparison} />{!summary && quote.currency !== 'USD' && quote.currency !== 'pt' && <small>{currencyLabel(quote.currency)}</small>}</span>
    {showKrw && quote.currency === 'USD' && <KrwEquivalent id={id} />}
    {(quote.domesticMarket || quote.referenceFeed || quote.delayed || summary) && change === null ? null : <span className={`market-featured-change numerals ${direction}`}>
      <span className="quote-change-prefix">{!summary && quote.absolute !== null && !quote.neutral && <span data-testid="quote-absolute">{liveChange(quote.absolute, '', decimals)}</span>}{pairedChange && '('}</span>
      {formattedChange}{pairedChange && <span className="quote-change-suffix">)</span>}
    </span>}
    {showComparison && change !== null && quote.sessionCloseComparison && <span className="market-quote-comparison">{quote.comparison}</span>}
    </>}
  </span>
}

export function LiveMarketNotices({ id }: { id: string }) {
  const quote = useLiveQuote(id)
  return <div>{quote.notices.map(notice => <p className="feature-footnote" key={notice}>{notice}</p>)}</div>
}
