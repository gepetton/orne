import { shareClock, type ShareSnapshot } from './asset-share'
import { loadCanvasText } from './canvas-font'
import { candlePriceLineColor, downColor, upColor, type Candle } from './candle-data'
import { etfMarks, markSizes, marketIconPath, tickerMarks } from './market/asset-artwork'
import { OrneIcon, orneIconCategory, type OrneIconCategory, type OrneIconName } from '../shared/icons/OrneIcon'

const width = 324, height = 292, scale = 3
export const kakaoCardWidth = width * scale
export const kakaoCardHeight = height * scale
const margin = 17, textWidth = width - 2 * margin
const ink = '#19252f', muted = '#515c66'
type Asset = Extract<ShareSnapshot, { kind: 'asset' }>
const periodLabels: Partial<Record<Asset['interval'], string>> = { '1d': '일봉', '1w': '주봉', '1M': '월봉', '1y': '연봉' }

function font(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px Pretendard, sans-serif`
}

async function loadImage(path: string | undefined) {
  if (!path) return null
  const image = new Image()
  image.src = path
  return image.decode().then(() => image, () => null)
}

// Light-theme badge colors of orne-icons.css, read from the color tokens so the card matches the market list.
const badgeTokens: Partial<Record<OrneIconCategory, [ink: string, background: string]>> = {
  indices: ['--orne-accent-65', '--orne-accent-04'], rates: ['--orne-accent-61', '--orne-accent-02'], fx: ['--orne-accent-57', '--orne-accent-08'],
  energy: ['--orne-accent-53', '--orne-accent-13'], inflation: ['--orne-accent-56', '--orne-accent-14'], employment: ['--orne-accent-60', '--orne-accent-11'],
  sentiment: ['--orne-accent-63', '--orne-accent-17'], growth: ['--orne-accent-58', '--orne-accent-16'], utility: ['--orne-accent-69', '--orne-accent-03'],
}
type Badge = { url: string; background: string }

function svgMarkup(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(svgMarkup).join('')
  if (typeof node !== 'object') return String(node)
  const { type, props } = node as { type: unknown; props: Record<string, unknown> }
  const children = svgMarkup(props.children)
  if (typeof type !== 'string') return children
  const attributes = Object.entries(props)
    .filter(([key, value]) => key !== 'children' && (typeof value === 'string' || typeof value === 'number' || value === true))
    .map(([key, value]) => `${key === 'viewBox' ? key : key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}="${String(value)}"`)
  return `<${type} ${attributes.join(' ')}>${children}</${type}>`
}

// An index, currency or rate has no company logo, so it gets the market list's drawn badge.
function orneBadge(icon: string): Badge | null {
  const category = orneIconCategory(icon), tokens = category && badgeTokens[category]
  if (!tokens) return null
  const root = getComputedStyle(document.documentElement)
  const [ink, background] = tokens.map(token => root.getPropertyValue(token).trim())
  if (!ink || !background) return null
  const svg = svgMarkup(OrneIcon({ name: icon as OrneIconName, size: 64 })).replaceAll('currentColor', ink)
  return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, background }
}

function drawHeader(ctx: CanvasRenderingContext2D, asset: Asset, logo: HTMLImageElement | null, orne: HTMLImageElement | null, badge: string | null) {
  const size = 28, centerY = 35, iconX = margin
  const tickerMark = tickerMarks[asset.icon]
  const mark = etfMarks[asset.icon] ?? tickerMark
  const nameX = iconX + size + 7
  if (logo && badge) {
    ctx.fillStyle = badge
    ctx.beginPath()
    ctx.roundRect(iconX, centerY - size / 2, size, size, Math.round(size * .31))
    ctx.fill()
    ctx.drawImage(logo, iconX + (size - 17) / 2, centerY - 17 / 2, 17, 17)
  } else if (logo) {
    const ratio = size / Math.max(logo.naturalWidth, logo.naturalHeight)
    const w = logo.naturalWidth * ratio, h = logo.naturalHeight * ratio
    ctx.drawImage(logo, iconX + (size - w) / 2, centerY - h / 2, w, h)
  } else if (mark) {
    ctx.save()
    ctx.fillStyle = mark.background
    ctx.beginPath()
    ctx.arc(iconX + size / 2, centerY, size / 2, 0, 2 * Math.PI)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = mark.color ?? '#fff'
    // Company marks size each line to its text, as the market list does; ETF badges keep their fixed sizes.
    const sizes = tickerMark ? markSizes(tickerMark) : undefined
    const px = (share: number | undefined, fixed: number) => share === undefined ? fixed : share * size / 100
    const lines: [string, number][] = [
      [mark.label, px(sizes?.first, mark.secondLine ? 8 : 12)],
      ...(mark.secondLine ? [[mark.secondLine, px(sizes?.second, 8)] as [string, number]] : []),
    ]
    // Stack the lines around the circle's center, one px apart as in the list badge.
    let y = centerY - (lines.reduce((sum, [, lineSize]) => sum + lineSize, 0) + lines.length - 1) / 2
    for (const [text, lineSize] of lines) {
      font(ctx, 700, lineSize)
      ctx.fillText(text, iconX + size / 2, y + lineSize / 2 + .5, size - (tickerMark ? 1 : 4))
      y += lineSize + 1
    }
    ctx.restore()
  } else {
    // No ORNE icon: the same initial badge the market list shows.
    ctx.save()
    ctx.fillStyle = '#edf0f3'
    ctx.beginPath()
    ctx.arc(iconX + size / 2, centerY, size / 2, 0, 2 * Math.PI)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ink
    font(ctx, 600, 13)
    ctx.fillText(Array.from(asset.name)[0] ?? '', iconX + size / 2, centerY + 1)
    ctx.restore()
  }
  const serviceSize = 24, serviceX = width - margin - serviceSize
  if (orne) ctx.drawImage(orne, serviceX, centerY - serviceSize / 2, serviceSize, serviceSize)
  // The card names the asset only; the ticker stays on the asset page.
  const nameSpace = serviceX - 10 - nameX
  let nameSize = 21
  font(ctx, 700, nameSize)
  while (nameSize > 15 && ctx.measureText(asset.name).width > nameSpace) font(ctx, 700, --nameSize)
  ctx.fillStyle = ink
  ctx.fillText(asset.name, nameX, 42, nameSpace)
}

function changeColor(change: string) {
  return change.startsWith('+') ? upColor : /^[-−]/.test(change) ? downColor : muted
}

// The card names what the change is measured from, in the detail page's short words.
function changeBasis(comparison: string) {
  if (comparison === '마감 대비') return comparison
  return comparison.includes('오전 9시') ? '오전 9시 대비' : ''
}

function drawPrice(ctx: CanvasRenderingContext2D, snapshot: Asset) {
  const { price, cardChange } = snapshot
  const basis = cardChange ? changeBasis(snapshot.comparison) : ''
  // Price, change and basis always share one line; a long line shrinks all three by the same ratio.
  const measure = (scale: number) => {
    font(ctx, 700, 33 * scale); const p = ctx.measureText(price).width
    font(ctx, 600, 13 * scale); const c = cardChange ? ctx.measureText(cardChange).width : 0
    font(ctx, 500, 11 * scale); const b = basis ? ctx.measureText(basis).width : 0
    return p + (c ? 5 * scale + c : 0) + (b ? 5 * scale + b : 0)
  }
  let scale = Math.min(1, textWidth / measure(1))
  while (scale > .4 && measure(scale) > textWidth) scale -= .01
  font(ctx, 700, 33 * scale)
  let x = margin
  ctx.fillStyle = ink
  ctx.fillText(price, x, 84)
  x += ctx.measureText(price).width + 5 * scale
  if (cardChange) {
    font(ctx, 600, 13 * scale)
    ctx.fillStyle = changeColor(cardChange)
    ctx.fillText(cardChange, x, 84)
    x += ctx.measureText(cardChange).width + 5 * scale
  }
  if (basis) {
    font(ctx, 500, 11 * scale)
    ctx.fillStyle = muted
    ctx.fillText(basis, x, 84)
  }
  return 105
}

function chartTicks(min: number, max: number, currency: string) {
  const ideal = Math.max((max - min) / 2, currency === 'KRW' ? 1 : 1e-8)
  const unit = 10 ** Math.floor(Math.log10(ideal))
  const spacing = ([5, 2.5, 2, 1].find(n => n * unit <= ideal) ?? 1) * unit
  const step = currency === 'KRW' ? Math.ceil(spacing) : spacing
  const first = Math.ceil(min / step)
  const count = Math.max(0, Math.floor(max / step) - first + 1)
  const values = count ? Array.from({ length: count }, (_, i) => (first + i) * step) : [(min + max) / 2]
  const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: currency === 'KRW' ? 0 : 8 })
  return values.map(value => {
    const number = format.format(value)
    return { value, label: currency === 'USD' ? `$${number}` : number + (currency === 'KRW' ? '원' : '') }
  })
}

function drawCandles(ctx: CanvasRenderingContext2D, data: Candle[], top: number, snapshot: Asset) {
  const bars = data.slice(-30), bottom = 238
  if (!bars.length) {
    font(ctx, 500, 13)
    ctx.fillStyle = muted
    ctx.fillText('차트 데이터가 없습니다.', margin, (top + bottom) / 2)
    return
  }
  const price = snapshot.priceValue
  const hasPriceLine = price !== null && Number.isFinite(price) && price > 0
  const min = Math.min(...bars.map(bar => bar.low), hasPriceLine ? price : Infinity)
  const max = Math.max(...bars.map(bar => bar.high), hasPriceLine ? price : -Infinity)
  const y = (value: number) => max === min ? (bottom + top) / 2 : bottom - 4 - (value - min) / (max - min) * (bottom - top - 8)
  const ticks = chartTicks(min, max, snapshot.currency)
  ctx.save()
  const priceY = hasPriceLine ? y(price) : null
  font(ctx, 600, 9.5)
  const badgeWidth = priceY === null ? 0 : Math.min(80, ctx.measureText(snapshot.price).width) + 8
  const badgeLeft = width - margin - badgeWidth
  font(ctx, 500, 9.5)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const axisWidth = Math.min(80, Math.max(...ticks.map(tick => ctx.measureText(tick.label).width)))
  const plotWidth = textWidth - Math.max(axisWidth, badgeWidth) - 7
  for (const tick of ticks) {
    const at = y(tick.value)
    ctx.fillStyle = '#eef1f3'
    ctx.fillRect(margin, at, plotWidth, .7)
    if (priceY !== null && Math.abs(at - priceY) < 13) continue
    ctx.fillStyle = '#66737f'
    ctx.fillText(tick.label, width - margin, at, axisWidth)
  }
  if (priceY !== null) {
    const color = candlePriceLineColor(price, snapshot.asOf, snapshot.interval, bars.at(-1), muted)
    ctx.strokeStyle = color
    ctx.lineWidth = .8
    ctx.setLineDash([2, 2])
    ctx.beginPath()
    ctx.moveTo(margin, priceY)
    ctx.lineTo(badgeLeft, priceY)
    ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(badgeLeft, priceY - 7, badgeWidth, 14, 2)
    ctx.fill()
    font(ctx, 600, 9.5)
    ctx.fillStyle = '#fff'
    ctx.fillText(snapshot.price, width - margin - 4, priceY, badgeWidth - 8)
  }
  ctx.restore()
  const step = plotWidth / Math.max(12, bars.length), body = Math.min(step * .58, 7)
  bars.forEach((bar, index) => {
    const x = margin + plotWidth - step * (bars.length - index - .5)
    ctx.fillStyle = bar.close >= bar.open ? upColor : downColor
    ctx.fillRect(x - .55, y(bar.high), 1.1, Math.max(1, y(bar.low) - y(bar.high)))
    ctx.fillRect(x - body / 2, y(Math.max(bar.open, bar.close)), body, Math.max(1.4, Math.abs(y(bar.open) - y(bar.close))))
  })
}

export async function renderKakaoCard(snapshot: Asset, signal: AbortSignal): Promise<File> {
  // Only ORNE-drawn icons go out; companies and crypto get their ticker badge.
  const iconPath = marketIconPath(snapshot.icon)
  const badge = iconPath || etfMarks[snapshot.icon] || tickerMarks[snapshot.icon] ? null : orneBadge(snapshot.icon)
  const [logo, orne, bars] = await Promise.all([
    loadImage(iconPath ?? badge?.url), loadImage('/assets/brand/on-family/orne_symbol_color_1024.png'),
    snapshot.loadBars ? snapshot.loadBars(signal) : snapshot.bars,
  ])
  const paint = (ctx: CanvasRenderingContext2D) => paintCard(ctx, snapshot, logo, orne, bars, logo && badge ? badge.background : null)
  await loadCanvasText(paint)
  const canvas = document.createElement('canvas')
  canvas.width = kakaoCardWidth
  canvas.height = kakaoCardHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('공유 이미지를 만들 수 없습니다.')
  ctx.scale(scale, scale)
  paint(ctx)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    result => result ? resolve(result) : reject(new Error('공유 이미지를 만들 수 없습니다.')), 'image/png'))
  return new File([blob], `orne-${snapshot.id}.png`, { type: 'image/png' })
}

function paintCard(ctx: CanvasRenderingContext2D, snapshot: Asset, logo: HTMLImageElement | null, orne: HTMLImageElement | null, bars: Candle[], badge: string | null) {
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  drawHeader(ctx, snapshot, logo, orne, badge)
  // The footer already says the price is estimated from futures, so the price sits right under the header.
  const chartTop = drawPrice(ctx, snapshot)
  const label = periodLabels[snapshot.interval]
  if (bars.length && label) {
    ctx.save()
    font(ctx, 500, 10)
    ctx.fillStyle = muted
    ctx.textAlign = 'right'
    ctx.fillText(label, width - margin, chartTop + 5)
    ctx.restore()
  }
  drawCandles(ctx, bars, chartTop + (label ? 10 : 0), snapshot)
  font(ctx, 500, 12.5)
  ctx.fillStyle = '#44505b'
  ctx.fillText('선물 시세를 바탕으로 추정한 가격이에요.', margin, 258)
  font(ctx, 500, 11.5)
  ctx.fillStyle = '#66737f'
  // The footer shows when the card was shared.
  ctx.fillText(`${shareClock.format(Date.parse(snapshot.capturedAt))} 기준`, margin, 277)
}
