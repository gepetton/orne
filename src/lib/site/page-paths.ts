// The addresses of the pages. An asset keeps its internal id everywhere else; only its page address
// uses the name below. An asset without an entry has its id as the address.
const marketNames: Record<string, string> = {
  'demo-smsn-usdc': 'samsung-electronics', 'demo-sk-hynix': 'sk-hynix', 'demo-hyundai': 'hyundai-motor', 'demo-naver': 'naver',
  'demo-nvda-usdc': 'nvidia', 'demo-aapl-usdc': 'apple', 'demo-tsla-usdc': 'tesla', 'demo-msft-usdc': 'microsoft', 'demo-amzn-usdc': 'amazon',
  'openai-pre-ipo': 'openai', 'anthropic-pre-ipo': 'anthropic', 'demo-spacex-candidate': 'spacex',
  'demo-soxl-usd': 'soxl', 'demo-koru-usd': 'koru',
  'demo-btc-usdc': 'bitcoin', 'demo-eth-usdc': 'ethereum', 'demo-sol-usdc': 'solana', 'demo-xrp-usdc': 'xrp',
  'demo-gold-usdc': 'gold', 'silver-spot': 'silver', 'copper-spot': 'copper',
  'wti-spot': 'wti', 'brent-spot': 'brent', 'henry-hub-gas': 'natural-gas',
}
const names = new Map(Object.entries(marketNames))
const ids = new Map(Object.entries(marketNames).map(([id, name]) => [name, id]))

export const arenaPath = '/arena'
export const arenaTradePath = '/arena/trade'
export const marketPath = (id: string) => `/markets/${encodeURIComponent(names.get(id) ?? id)}`

/** The internal id of the asset whose page this is; undefined for any other page. */
export function marketIdOf(pathname: string): string | undefined {
  const name = /^\/markets\/([^/]+)\/?$/.exec(pathname)?.[1]
  return name && (ids.get(name) ?? name)
}

/** Earlier addresses and where each page is now. vercel.json holds the same pairs as permanent redirects. */
export const movedPages: ReadonlyMap<string, string> = new Map([
  ['/competitions', arenaPath], ['/competitions/trade', arenaTradePath],
  ...[...names.keys()].map(id => [`/markets/${id}`, marketPath(id)] as const),
])
export const movedPath = (pathname: string) => movedPages.get(pathname.replace(/\/+$/, ''))
