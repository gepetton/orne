import type { DetailAsset } from './detail-assets'
import type { Candle } from './candle-data'

// UI-only synthetic fixtures. Never used by the ingestion or pricing APIs.
export function demoCandles(asset: DetailAsset) {
  let seed = [...asset.id].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 7)
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const end = Math.floor(Date.parse(asset.market?.asOf ?? '2026-09-12T21:42:00Z') / 60000) * 60
  const price = Number(asset.price)
  function generate(count: number, step: number, volatility: number): Candle[] {
    const close = [price]
    let previous = price
    for (let i = 1; i < count; i++) {
      previous *= 1 + (random() - .49) * volatility
      close.push(previous)
    }
    close.reverse()
    return close.map((value, index) => {
      const open = close[index - 1] ?? value
      const wick = value * volatility * (.1 + random() * .4)
      return { time: end - (count - 1 - index) * step, open, high: Math.max(open, value) + wick, low: Math.max(.000001, Math.min(open, value) - wick), close: value,
        ...(asset.market ? { volume: Math.round(100 + random() ** 3 * 18000) } : {}) }
    })
  }
  const minute = generate(5 * 1440, 60, .0018)
  const daily = generate(730, 86400, .035).map(bar => ({ ...bar, time: Math.floor(bar.time / 86400) * 86400 }))
  // The last daily candle and intraday view describe the same synthetic day.
  const last = daily.at(-1)
  if (!last) return { minute, daily }
  const today = minute.filter(bar => bar.time >= last.time)
  const first = today[0]
  if (!first) return { minute, daily }
  const volumes = today.flatMap(bar => bar.volume === undefined ? [] : [bar.volume])
  daily[daily.length - 1] = { time: last.time, open: first.open, high: Math.max(...today.map(b => b.high)), low: Math.min(...today.map(b => b.low)), close: price,
    ...(volumes.length === today.length ? { volume: volumes.reduce((sum, v) => sum + v, 0) } : {}) }
  return { minute, daily }
}
