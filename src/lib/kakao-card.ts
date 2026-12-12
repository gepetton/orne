import { shareClock, type ShareSnapshot } from './asset-share'
import { loadCanvasText } from './canvas-font'
import { candlePriceLineColor, downColor, upColor, type Candle } from './candle-data'
import { etfMarks, marketIconPath } from './market/asset-artwork'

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

function drawHeader(ctx: CanvasRenderingContext2D, asset: Asset, logo: HTMLImageElement | null, orne: HTMLImageElement | null) {
  const size = 28, centerY = 35, iconX = margin
  const ticker = asset.symbol
  const mark = etfMarks[asset.icon]
  const nameX = logo || mark ? iconX + size + 7 : margin
  if (logo) {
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
    font(ctx, 700, mark.secondLine ? 8 : 12)
    ctx.fillText(mark.label, iconX + size / 2, centerY - (mark.secondLine ? 5 : 0), size - 4)
    if (mark.secondLine) ctx.fillText(mark.secondLine, iconX + size / 2, centerY + 5, size - 4)
    ctx.restore()
  }
  const serviceSize = 24, serviceX = width - margin - serviceSize
  if (orne) ctx.drawImage(orne, serviceX, centerY - serviceSize / 2, serviceSize, serviceSize)
  font(ctx, 550, 11)
  const tickerWidth = Math.min(90, ctx.measureText(ticker).width)
  const nameSpace = serviceX - 10 - tickerWidth - 5 - nameX
  let nameSize = 21
  font(ctx, 700, nameSize)
  while (nameSize > 15 && ctx.measureText(asset.name).width > nameSpace) font(ctx, 700, --nameSize)
  const nameWidth = Math.min(nameSpace, ctx.measureText(asset.name).width)
  ctx.fillStyle = ink
  ctx.fillText(asset.name, nameX, 42, nameSpace)
  font(ctx, 550, 11)
  ctx.fillStyle = muted
  ctx.fillText(ticker, nameX + nameWidth + 5, 41, tickerWidth)
}

function changeColor(change: string) {
  return change.startsWith('+') ? upColor : /^[-−]/.test(change) ? downColor : muted
}

function drawPrice(ctx: CanvasRenderingContext2D, snapshot: Asset) {
  const { price, cardChange } = snapshot
  font(ctx, 600, 13)
  const changeWidth = cardChange ? ctx.measureText(cardChange).width + 5 : 0
  let size = 33
  font(ctx, 700, size)
  while (size > 24 && ctx.measureText(price).width + changeWidth > textWidth) font(ctx, 700, --size)
  const split = changeWidth > 0 && ctx.measureText(price).width + changeWidth > textWidth
  if (split) font(ctx, 700, 33)
  const priceWidth = ctx.measureText(price).width
  ctx.fillStyle = ink
  ctx.fillText(price, margin, 118, textWidth)
  if (cardChange) {
    font(ctx, 600, 13)
    ctx.fillStyle = changeColor(cardChange)
    ctx.fillText(cardChange, split ? margin : margin + priceWidth + 5, split ? 138 : 118, textWidth)
  }
  return split ? 150 : 139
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
  const bars = data.slice(-30), bottom = 229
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
  const iconPath = marketIconPath(snapshot.icon)
  const [logo, orne, bars] = await Promise.all([
    loadImage(iconPath), loadImage('/assets/brand/on-family/orne_symbol_color_1024.png'),
    snapshot.loadBars ? snapshot.loadBars(signal) : snapshot.bars,
  ])
  const paint = (ctx: CanvasRenderingContext2D) => paintCard(ctx, snapshot, logo, orne, bars)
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

function paintCard(ctx: CanvasRenderingContext2D, snapshot: Asset, logo: HTMLImageElement | null, orne: HTMLImageElement | null, bars: Candle[]) {
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  drawHeader(ctx, snapshot, logo, orne)
  font(ctx, 540, 13)
  ctx.fillStyle = muted
  ctx.fillText('선물 기반 추정가', margin, 81)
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
  const stamp = Date.parse(snapshot.delayed ? snapshot.asOf : snapshot.capturedAt)
  const time = Number.isFinite(stamp) ? `${shareClock.format(stamp)} 한국시간` : '관측 시각 미제공'
  ctx.fillText(snapshot.delayed ? `${time} 마지막 수신값` : time, margin, 277)
}
