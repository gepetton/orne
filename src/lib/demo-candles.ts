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
    for (let i = 1; i < count; i++) close.push(close[i - 1] * (1 + (random() - .49) * volatility))
    close.reverse()
    return close.map((value, index) => {
      const open = close[Math.max(0, index - 1)]
      const wick = value * volatility * (.1 + random() * .4)
      return { time: end - (count - 1 - index) * step, open, high: Math.max(open, value) + wick, low: Math.max(.000001, Math.min(open, value) - wick), close: value,
        ...(asset.market ? { volume: Math.round(100 + random() ** 3 * 18000) } : {}) }
    })
  }
  const minute = generate(5 * 1440, 60, .0018)
  const daily = generate(730, 86400, .035).map(bar => ({ ...bar, time: Math.floor(bar.time / 86400) * 86400 }))
  // The last daily candle and intraday view describe the same synthetic day.
  const today = minute.filter(bar => bar.time >= daily.at(-1)!.time)
  daily[daily.length - 1] = { time: daily.at(-1)!.time, open: today[0].open, high: Math.max(...today.map(b => b.high)), low: Math.min(...today.map(b => b.low)), close: price,
    ...(asset.market ? { volume: today.reduce((sum, b) => sum + b.volume!, 0) } : {}) }
  return { minute, daily }
}
