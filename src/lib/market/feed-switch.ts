import type { LiveQuote } from './api'

type Quotes = Record<string, LiveQuote>
type Feed = (update: (quotes: Quotes) => void) => () => void

/**
 * Moves instruments between two feeds without an empty screen: an instrument stays on the feed it
 * is shown from until the chosen one brings its first value, and a quote never mixes the two.
 */
export function createFeedSwitch<Name extends string>(ids: string[], feeds: Record<Name, Feed>, publish: (quotes: Quotes) => void) {
  const running = new Map<Name, () => void>()
  const shown = new Map<string, Name>()
  let chosen: Name | undefined

  function stopUnused() {
    for (const [name, stop] of running) {
      if (name === chosen || [...shown.values()].includes(name)) continue
      running.delete(name)
      stop()
    }
  }
  function receive(name: Name, quotes: Quotes) {
    const update: Quotes = {}
    for (const id of ids) {
      const quote = quotes[id], current = shown.get(id)
      if (!quote) continue
      if (current !== name) {
        if (name !== chosen || (current !== undefined && quote.value === null)) continue
        // An empty first answer is drawn but does not hold the instrument on this feed.
        if (quote.value !== null) shown.set(id, name)
      }
      update[id] = quote
    }
    if (Object.keys(update).length) publish(update)
    stopUnused()
  }
  return {
    choose(name: Name) {
      if (name === chosen) return
      chosen = name
      if (!running.has(name)) {
        // A feed can answer while it is being subscribed, before its stop function exists.
        let stopped = false, stop = () => {}
        running.set(name, () => { stopped = true; stop() })
        stop = feeds[name](quotes => { if (!stopped) receive(name, quotes) })
      }
      stopUnused()
    },
    stop() {
      for (const stop of running.values()) stop()
      running.clear()
    },
  }
}
