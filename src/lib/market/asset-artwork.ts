// Companies and crypto show their name or ticker on a circle in the company's representative color,
// so no third-party logo artwork is bundled, hotlinked or drawn into shared images.
type TickerMark = { label: string; secondLine?: string; background: string; color?: string }
export const tickerMarks: Record<string, TickerMark> = {
  SMSN: { label: '삼성', secondLine: '전자', background: '#1428a0' },
  '000660': { label: '하이닉스', background: '#ea002c' },
  '005380': { label: '현대', secondLine: '자동차', background: '#002c5f' },
  '035420': { label: 'NAVER', background: '#03c75a' },
  LGELECTRONICS: { label: 'LG', secondLine: '전자', background: '#a50034' },
  HANMI: { label: '한미', secondLine: '반도체', background: '#00479d' },
  SAMSUNGEM: { label: '삼성', secondLine: '전기', background: '#1428a0' },
  DOOSENER: { label: '두산', secondLine: '에너', background: '#005eb8' },
  DOOSBOT: { label: '두산', secondLine: '로보', background: '#005eb8' },
  KBFG: { label: 'KB', secondLine: '금융', background: '#ffbc00', color: '#2b2620' },
  LGENERGY: { label: 'LG', secondLine: '에너지', background: '#a50034' },
  SSBIOLOGICS: { label: '삼성', secondLine: '바이오', background: '#1428a0' },
  KIA: { label: '기아', background: '#05141f' },
  KAKAO: { label: '카카오', background: '#fee500', color: '#191919' },
  NVDA: { label: 'NVDA', background: '#76b900', color: '#0b1a00' },
  AAPL: { label: 'AAPL', background: '#1d1d1f' },
  TSLA: { label: 'TSLA', background: '#e31937' },
  MSFT: { label: 'MSFT', background: '#0078d4' },
  AMZN: { label: 'AMZN', background: '#ff9900', color: '#232f3e' },
  MU: { label: 'MU', background: '#0077c8' },
  SNDK: { label: 'SNDK', background: '#ed1c24' },
  INTC: { label: 'INTC', background: '#0068b5' },
  KIOXIA: { label: 'KIO', secondLine: 'XIA', background: '#c4c8cb', color: '#1d1d1f' },
  BTC: { label: 'BTC', background: '#f7931a' },
  ETH: { label: 'ETH', background: '#627eea' },
  SOL: { label: 'SOL', background: '#9945ff' },
  XRP: { label: 'XRP', background: '#23292f' },
  ANTHROPIC: { label: 'ANT', background: '#d97757' },
  OPENAI: { label: 'Open', secondLine: 'AI', background: '#000000' },
  SPACEX: { label: 'SPCX', background: '#005288' },
}

// Font size for one badge line as a share of the circle: Hangul is about a full em wide,
// capitals and digits about two thirds, so each line spans nearly the full width of the circle.
// Line sizes for a mark of one or two lines.
export function markSizes(mark: TickerMark) {
  const lineMax = mark.secondLine ? 34 : 46
  return { first: markLineSize(mark.label, lineMax), second: markLineSize(mark.secondLine ?? '', lineMax) }
}

function markLineSize(text: string, max: number) {
  const width = Array.from(text).reduce((sum, char) => sum + (/[\u3131-\uD7A3]/.test(char) ? 1 : /[A-Z0-9]/.test(char) ? .68 : .56), 0)
  return Math.min(max, 94 / Math.max(width, 1))
}

export const etfMarks: Record<string, { label: string; secondLine?: string; background: string; color?: string }> = {
  KORU: { background: '#0064ab', label: '3x' },
  SOXL: { background: '#f79a23', color: '#1b252d', label: '3x' }, SOXS: { background: '#833637', label: '인버스', secondLine: '3x' },
  QQQ: { background: '#01398a', label: '나스닥', secondLine: '100' },
  TQQQ: { background: '#0b7a6f', label: '3x' }, SQQQ: { background: '#4b2f6b', label: '인버스', secondLine: '3x' },
  SPY: { background: '#243e31', label: 'S&P', secondLine: '500' },
  KODEX200: { background: '#1455ff', label: '코스피', secondLine: '200' },
}

export const commodityIcons = new Map([
  ['oil-barrel', 'oil-barrel.webp'], ['gold-bars', 'gold-bars.webp'], ['natural-gas', 'natural-gas.webp'],
  ['silver-ingot', 'silver-ingot.webp'], ['copper-coil', 'copper-coil.webp'], ['agriculture', 'agriculture.webp'],
])

export function marketIconPath(key: string) {
  const commodity = commodityIcons.get(key)
  return commodity ? `/assets/commodity-icons/${commodity}` : undefined
}
