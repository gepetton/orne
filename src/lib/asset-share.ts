import Decimal from 'decimal.js'
import { arenaPath, marketPath } from './site/page-paths'
import { liveChange, liveNumber, marketPriceDecimals, type LiveQuote } from './market/api'
import type { Candle, CandleInterval } from './candle-data'
import { loadCanvasText } from './canvas-font'

type ShareTarget = { id: string; url: string; capturedAt: string }
type AssetLinkSnapshot = ShareTarget & { kind: 'asset-link'; name: string; symbol: string }
type AssetShareSnapshot = ShareTarget & {
  kind: 'asset'; name: string; symbol: string; icon: string; hasPrice: boolean; price: string; change: string; cardChange: string;
  priceValue: number | null; percent: string; comparison: string; asOf: string; delayed: boolean;
  interval: CandleInterval; bars: Candle[]; currency: string; loadBars?: (signal: AbortSignal) => Promise<Candle[]>
}
type PerformanceSnapshot = ShareTarget & { kind: 'performance'; id: 'practice' | 'arena'; label: string; value: string; evaluatedAt: string }
export type ShareSnapshot = AssetShareSnapshot | AssetLinkSnapshot | PerformanceSnapshot

export const publicSite = new URL(import.meta.env.VITE_PUBLIC_SITE_URL || 'https://오르네.kr').origin
export const shareClock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export function shareAssetLink(id: string, name: string, symbol: string): AssetLinkSnapshot {
  return { kind: 'asset-link', id, name, symbol, url: new URL(marketPath(id), publicSite).href, capturedAt: new Date().toISOString() }
}

export function shareSnapshot(id: string, name: string, symbol: string, quote: LiveQuote, bars: Candle[], interval: CandleInterval, icon: string): AssetShareSnapshot {
  const digits = marketPriceDecimals(id, quote.currency)
  const price = quote.value === null ? '가격 미제공' : quote.currency === 'USD'
    ? `$${liveNumber(quote.value, digits)}` : `${liveNumber(quote.value, digits)}${quote.currency === 'KRW' ? '원' : ` ${quote.currency}`}`
  const amount = quote.absolute === null ? '' : liveChange(quote.absolute, '', digits)
  const money = amount && (quote.currency === 'USD' ? amount.replace(/\d/, digit => '$' + digit)
    : amount + (quote.currency === 'KRW' ? '원' : ` ${quote.currency}`))
  const percent = quote.percent === null ? '' : liveChange(quote.percent)
  const hasPrice = quote.value !== null
  const change = hasPrice && percent ? `${amount}(${percent})` : '등락 미제공'
  const cardChange = hasPrice ? (money && percent ? `${money}(${percent})` : money || percent) : ''
  return { ...shareAssetLink(id, name, symbol), kind: 'asset', icon, price, percent, change, cardChange, hasPrice,
    priceValue: quote.value === null ? null : Number(quote.value),
    comparison: quote.percent === null ? '' : quote.comparison, asOf: quote.asOf ?? '',
    delayed: !!quote.delayed, interval, currency: quote.currency,
    bars: quote.value === null ? [] : bars.filter(b => [b.time, b.open, b.high, b.low, b.close].every(Number.isFinite)).slice(-80).map(b => ({ ...b })) }
}
export function practiceShareSnapshot(returnPercent: string, evaluatedAt: string): PerformanceSnapshot {
  const rate = new Decimal(returnPercent).toDecimalPlaces(2)
  const formatted = `${rate.gt(0) ? '+' : ''}${rate.toFixed(2)}%`
  return { kind: 'performance', id: 'practice', url: new URL('/practice', publicSite).href, label: '모의매매 보유 수익률', value: formatted, evaluatedAt, capturedAt: new Date().toISOString() }
}
export function arenaRankSnapshot(contestId: string, contestName: string, rank: number, evaluatedAt: string): PerformanceSnapshot {
  const url = new URL(arenaPath, publicSite)
  url.searchParams.set('contest', contestId)
  url.searchParams.set('view', 'leaderboard')
  return { kind: 'performance', id: 'arena', label: `Arena ${contestName} 내 순위`, value: `${rank}위`, evaluatedAt,
    url: url.href, capturedAt: new Date().toISOString() }
}
export function shareClipboardText(snapshot: ShareSnapshot) {
  return snapshot.kind === 'performance' ? `오르네 ${snapshot.label} ${snapshot.value}\n${snapshot.url}` : snapshot.url
}
export function shareTime(value: string) {
  return value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(value)) + ' KST' : '관측 시각 미제공'
}

/** Draw the captured values without reading the page or requesting remote images. */
export async function storyImage(snapshot: ShareSnapshot): Promise<Blob> {
  await loadCanvasText(ctx => paintStory(ctx, snapshot))
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1920
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('이미지를 만들 수 없습니다. 다시 시도해 주세요.')
  paintStory(ctx, snapshot)
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지 저장을 준비하지 못했습니다.')), 'image/png'))
}

function paintStory(ctx: CanvasRenderingContext2D, snapshot: ShareSnapshot) {
  const ink = '#1B252D', muted = '#667681', accent = '#527D97'
  ctx.fillStyle = '#F7F9FA'; ctx.fillRect(0, 0, 1080, 1920)
  const text = (value: string, x: number, y: number, size: number, color = ink, weight = 500, maxWidth = 920) => {
    ctx.fillStyle = color
    do { ctx.font = `${weight} ${size}px Pretendard, sans-serif`; size-- } while (ctx.measureText(value).width > maxWidth && size > 18)
    ctx.fillText(value, x, y)
  }
  const displayUrl = decodeURI(snapshot.url).replace('xn--950bq1nn2k.kr', '오르네.kr')
  text('오르네', 80, 160, 48, ink, 750)
  if (snapshot.kind === 'performance') {
    const direction = snapshot.value.startsWith('+') ? '#d63845' : snapshot.value.startsWith('-') ? '#3468ce' : ink
    text(snapshot.label, 80, 652, 64, ink, 650)
    text(snapshot.value, 80, 842, 144, direction, 700)
    text(`평가 시각 · ${shareTime(snapshot.evaluatedAt)}`, 80, 945, 30, muted)
    text(snapshot.id === 'arena' ? '오르네에서 대회 순위 보기' : '오르네에서 모의매매하기', 80, 1670, 36, ink, 650)
    text(displayUrl, 80, 1725, 26, accent)
    return
  }
  if (snapshot.kind === 'asset-link') {
    text(snapshot.name, 80, 790, 92, ink, 700)
    text(snapshot.symbol.replace(/\/.*$/, ''), 80, 875, 38, muted)
    text('오르네에서 종목 보기', 80, 1670, 36, ink, 650)
    text(displayUrl, 80, 1725, 26, accent)
    return
  }
  text('종목 한눈에', 80, 310, 28, accent)
  text(snapshot.name, 80, 398, 66, ink, 700)
  text(`${snapshot.symbol} · 선물 기반 참고가격`, 80, 456, 25, muted)
  text(snapshot.price, 80, 606, 94, ink, 650)
  const direction = snapshot.change.startsWith('+') ? '#d63845' : /^[-−]/.test(snapshot.change) ? '#3468ce' : muted
  text(snapshot.change, 80, 684, 40, direction, 600)
  text(snapshot.comparison, 80, 735, 25, muted)
  text(`가격 관측 · ${shareTime(snapshot.asOf)}`, 80, 803, 24, muted)
  if (snapshot.delayed) text('마지막 수신값', 80, 844, 24, muted)

  const bars = snapshot.bars, left = 80, top = 990, width = 920, height = 400
  text(bars.length ? `최근 ${bars.length}개 ${snapshot.interval} 봉 · ${snapshot.currency}` : '가격 추이', left, 934, 25, muted)
  const first = bars.at(0), last = bars.at(-1)
  if (first && last) {
    const min = Math.min(...bars.map(b => b.low)), max = Math.max(...bars.map(b => b.high)), range = max - min || Math.abs(max) * .01 || 1
    const y = (v: number) => top + height - 20 - (v - min) / range * (height - 40)
    for (let i = 0; i < 4; i++) { ctx.strokeStyle = '#e2e8eb'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, top + i * height / 3); ctx.lineTo(left + width, top + i * height / 3); ctx.stroke() }
    const step = width / bars.length
    bars.forEach((b, i) => {
      ctx.fillStyle = ctx.strokeStyle = b.close >= b.open ? '#d63845' : '#3468ce'
      const x = left + (i + .5) * step
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y(b.high)); ctx.lineTo(x, y(b.low)); ctx.stroke()
      ctx.fillRect(x - Math.min(step * .6, 14) / 2, Math.min(y(b.open), y(b.close)), Math.min(step * .6, 14), Math.max(3, Math.abs(y(b.open) - y(b.close))))
    })
    text(shareTime(new Date(first.time * 1000).toISOString()), left, 1450, 22, muted)
    text(`~ ${shareTime(new Date(last.time * 1000).toISOString())}`, left, 1490, 22, muted)
  } else text('표시할 차트가 없습니다', left, 1190, 30, muted)
  text('실제 주식·현물 가격과 다를 수 있는 추정가격입니다.', 80, 1610, 25, muted)
  text(`공유 시각 · ${shareTime(snapshot.capturedAt)}`, 80, 1660, 23, muted)
  text('오르네에서 더 살펴보세요', 80, 1775, 32, ink, 650)
  text(displayUrl, 80, 1830, 24, accent)
}
