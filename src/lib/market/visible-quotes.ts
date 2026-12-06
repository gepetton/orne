import { createContext, useContext, useEffect, type RefObject } from 'react'

/**
 * Viewport demand for list quotes. A lazy provider subscribes an overseas key only while a screen
 * reads it and, when its quote element is tracked, while that element is near the viewport. A key
 * that leaves stays for a short grace so scrolling back and forth does not churn subscriptions;
 * the server's 60-second row retention covers a later re-add. Detail, order and holding providers
 * are not lazy and keep every key.
 */
export const leaveGraceMs = 8000
const viewportMargin = 200

type Tracked = { id: string; visible: boolean | undefined }

export class QuoteVisibility {
  private readonly elements = new Map<Element, Tracked>()
  // Ids currently treated as on screen, including the grace after they leave.
  private readonly shown = new Set<string>()
  private readonly leaving = new Map<string, ReturnType<typeof setTimeout>>()
  private observer: IntersectionObserver | undefined
  onChange: () => void = () => {}

  private readonly consumed: (id: string) => boolean

  constructor(consumed: (id: string) => boolean) { this.consumed = consumed }

  /** Tracks one quote element of `id`. Returns the cleanup. */
  observe(id: string, element: Element) {
    this.elements.set(element, { id, visible: undefined })
    // The new element may be off screen: the provider re-evaluates its keys.
    this.onChange()
    this.observer ??= typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(entries => this.report(entries), { rootMargin: `${viewportMargin}px` })
      : undefined
    this.observer?.observe(element)
    return () => {
      this.observer?.unobserve(element)
      if (this.elements.delete(element)) this.settle(id)
    }
  }

  /** Whether the stream should carry `id` (a binding id; `x|KRW` follows the elements of `x`). */
  wanted(id: string) {
    if (!this.consumed(id)) return false
    const base = id.endsWith('|KRW') ? id.slice(0, -4) : id
    let tracked = false
    for (const [element, state] of this.elements) {
      if (state.id !== base) continue
      tracked = true
      // Before the observer's first report, measure once so the first connection is already small.
      if (state.visible === undefined) state.visible = nearViewport(element)
      if (state.visible) this.shown.add(base)
    }
    return !tracked || this.shown.has(base)
  }

  /** Stops observing. Elements that mount again (Strict Mode) register anew. */
  dispose() {
    this.observer?.disconnect()
    this.observer = undefined
    this.leaving.forEach(timer => clearTimeout(timer))
    this.leaving.clear()
    this.elements.clear()
    this.shown.clear()
  }

  private report(entries: IntersectionObserverEntry[]) {
    const changed = new Set<string>()
    for (const entry of entries) {
      const state = this.elements.get(entry.target)
      if (!state) continue
      state.visible = entry.isIntersecting
      changed.add(state.id)
    }
    changed.forEach(id => this.settle(id))
  }

  private settle(id: string) {
    let tracked = false
    let visible = false
    for (const state of this.elements.values()) {
      if (state.id !== id) continue
      tracked = true
      if (state.visible !== false) visible = true
    }
    if (visible || !tracked) {
      const timer = this.leaving.get(id)
      if (timer !== undefined) { clearTimeout(timer); this.leaving.delete(id) }
      if (visible && !this.shown.has(id)) { this.shown.add(id); this.onChange() }
      if (!tracked && this.shown.delete(id)) this.onChange()
      return
    }
    if (!this.shown.has(id) || this.leaving.has(id)) return
    this.leaving.set(id, setTimeout(() => {
      this.leaving.delete(id)
      if (this.shown.delete(id)) this.onChange()
    }, leaveGraceMs))
  }
}

function nearViewport(element: Element) {
  const rect = element.getBoundingClientRect()
  if (!rect.width && !rect.height) return false
  return rect.bottom >= -viewportMargin && rect.top <= window.innerHeight + viewportMargin
    && rect.right >= -viewportMargin && rect.left <= window.innerWidth + viewportMargin
}

export const QuoteVisibilityContext = createContext<QuoteVisibility | undefined>(undefined)

/** Registers a rendered quote with the nearest lazy provider. Other providers ignore it. */
export function useQuoteViewport(id: string, element: RefObject<Element | null>) {
  const visibility = useContext(QuoteVisibilityContext)
  useEffect(() => {
    const current = element.current
    if (!visibility || !current) return
    return visibility.observe(id, current)
  }, [visibility, id, element])
}
