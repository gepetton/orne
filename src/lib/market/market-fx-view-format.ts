export const maxMarketFxViewBytes = 1024
export const marketFxViewMaxAgeMs = 15 * 60_000

// Only allow the publisher's six attributes, an optional signed two-decimal KRW change
// against the same close and a signed two-decimal percentage.
const span = /^<span data-orne-fx-change="1" data-observed-at="([^"]{20,35})" data-rate="((?:0|[1-9]\d{0,11})(?:\.\d{1,18})?)" data-rendered-at="([^"]{20,35})" data-weekend="([01])" data-baseline-date="(\d{4}-\d{2}-\d{2})"(?: data-change="((?:[+-](?:0|[1-9]\d{0,11})\.\d{2}|0\.00))")?>((?:[+-](?:0|[1-9]\d{0,8})\.\d{2}%|0\.00%)?)<\/span>$/
const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/

function validDate(date: string) {
  const time = Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

export function parseMarketFxView(source: string, now: number) {
  if (source.length > maxMarketFxViewBytes) return null
  const match = span.exec(source.trim())
  if (!match) return null
  const [, observedAt, rate, renderedAt, weekend, baselineDate, change, percent] = match
  if (!observedAt || !rate || !renderedAt || !weekend || !baselineDate || percent === undefined) return null
  if (!timestamp.test(observedAt) || !validDate(observedAt.slice(0, 10)) ||
      !timestamp.test(renderedAt) || !/(?:Z|\+00:00)$/.test(renderedAt) ||
      !validDate(renderedAt.slice(0, 10)) || !validDate(baselineDate) ||
      Number(rate) <= 0 || (rate.includes('.') && rate.endsWith('0')) || /^[+-]0\.00%$/.test(percent) ||
      (change !== undefined && (!percent || /^[+-]0\.00$/.test(change)))) return null
  const rendered = Date.parse(renderedAt)
  if (Date.parse(observedAt) > rendered || rendered > now || now - rendered >= marketFxViewMaxAgeMs) return null
  const html = `<span data-orne-fx-change="1" data-observed-at="${observedAt}" data-rate="${rate}" data-rendered-at="${renderedAt}" data-weekend="${weekend}" data-baseline-date="${baselineDate}"${change === undefined ? '' : ` data-change="${change}"`}>${percent}</span>`
  return { html, value: Number(rate), observedAt, weekend: weekend === '1', renderedAt: rendered, baselineDate, percent, change: change ?? null }
}
