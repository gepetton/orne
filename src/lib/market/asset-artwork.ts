export const brands: Record<string, string> = {
  SMSN: 'samsung', NVDA: 'nvidia', BTC: 'bitcoin', OPENAI: 'openai', ANTHROPIC: 'anthropic',
  '005380': 'hyundai', '035420': 'naver', AAPL: 'apple', TSLA: 'tesla', AMZN: 'amazon',
  ETH: 'ethereum', SOL: 'solana', XRP: 'ripple', SPACEX: 'spacex',
}

// Pin the user-selected official artwork instead of allowing CDN substitutions.
export const officialLogos: Record<string, string> = {
  SMSN: 'samsung-blue.svg', BTC: 'bitcoin.svg',
  LGELECTRONICS: 'lg-electronics-official.png', HANMI: 'hanmi-official.png',
  SAMSUNGEM: 'samsung-electro-mechanics-official.svg',
  ANTHROPIC: 'claude-official.svg', AMZN: 'amazon-wordmark-official.png',
  ETH: 'ethereum-official.svg', SOL: 'solana-official.png', XRP: 'xrp-official.svg',
}

export const etfMarks: Record<string, { label: string; secondLine?: string; background: string; color?: string }> = {
  KORU: { background: '#0064ab', label: '3x' },
  SOXL: { background: '#f79a23', color: '#1b252d', label: '3x' }, SOXS: { background: '#833637', label: '인버스', secondLine: '3x' },
  QQQ: { background: '#01398a', label: '나스닥', secondLine: '100' },
  SPY: { background: '#243e31', label: 'S&P', secondLine: '500' },
  KODEX200: { background: '#1455ff', label: '코스피', secondLine: '200' },
}

export const commodityIcons = new Map([
  ['oil-barrel', 'oil-barrel.png'], ['gold-bars', 'gold-bars.png'], ['natural-gas', 'natural-gas.png'],
  ['silver-ingot', 'silver-ingot.webp'], ['copper-coil', 'copper-coil.webp'], ['agriculture', 'agriculture.png'],
])

export function marketIconPath(key: string) {
  const commodity = commodityIcons.get(key)
  if (commodity) return `/assets/commodity-icons/${commodity}`
  const file = officialLogos[key]
  return file ? `/assets/market-icons/${file}` : undefined
}
