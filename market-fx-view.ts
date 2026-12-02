import { maxMarketFxViewBytes, parseMarketFxView } from './src/lib/market/market-fx-view-format.js'
import { domesticStockViewPath, isTemporaryMarketViewStatus, maxDomesticStockViewBytes, parseDomesticStockView } from './src/lib/market/domestic-stock-view-format.js'
import {
  domesticStockHistoryOhlcPath, domesticStockHistoryPath, maxDomesticStockHistoryBytes, maxDomesticStockHistoryOhlcBytes,
  parseDomesticStockHistory, parseDomesticStockHistoryOhlc,
} from './src/lib/market/domestic-stock-history-format.js'

export const marketFxViewPath = '/market-view/usd-krw'
export const temporarilyUnavailable = 503
const headers = {
  'Cache-Control': 'private, no-store',
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
}

export function isMarketViewPath(path: string) {
  return path === marketFxViewPath || path === domesticStockViewPath ||
    path === domesticStockHistoryPath || path === domesticStockHistoryOhlcPath
}

export function marketViewRequestError(url: URL, method: string, requestHeaders: Headers,
  hasBody = false, mobilePreview = false, allowedPath = isMarketViewPath(url.pathname), allowQuery = false) {
  if (method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } })
  if (!allowedPath || (!allowQuery && url.href.includes('?')) || hasBody ||
      requestHeaders.has('transfer-encoding') || ![null, '0'].includes(requestHeaders.get('content-length'))) {
    return new Response(null, { status: 400, headers })
  }
  // HTTP tailnet previews may lack Fetch Metadata. Require a same-origin referrer and a non-simple header there.
  const previewFetch = mobilePreview && requestHeaders.get('referer') === url.origin + '/' &&
    requestHeaders.get('x-orne-market-view') === '1'
  const site = requestHeaders.get('sec-fetch-site')
  const dest = requestHeaders.get('sec-fetch-dest')
  if ((site !== 'same-origin' && !(site === null && previewFetch)) ||
      (dest !== 'empty' && !(dest === null && previewFetch)) ||
      requestHeaders.get('sec-fetch-mode') === 'navigate' ||
      (requestHeaders.has('origin') && requestHeaders.get('origin') !== url.origin)) {
    return new Response(null, { status: 403, headers })
  }
  return null
}

export async function marketViewResponse(url: URL, method: string, requestHeaders: Headers,
  read: () => Promise<string | null | typeof temporarilyUnavailable>, hasBody = false, mobilePreview = false): Promise<Response> {
  const invalid = marketViewRequestError(url, method, requestHeaders, hasBody, mobilePreview)
  if (invalid) return invalid
  try {
    const source = await read()
    if (source === temporarilyUnavailable) return new Response(null, { status: url.pathname === marketFxViewPath ? 204 : 503, headers })
    const parse = url.pathname === marketFxViewPath ? parseMarketFxView
      : url.pathname === domesticStockHistoryOhlcPath ? parseDomesticStockHistoryOhlc
      : url.pathname === domesticStockHistoryPath ? parseDomesticStockHistory : parseDomesticStockView
    const body = source && parse(source, Date.now())?.html
    if (body) return new Response(body, { headers })
  } catch { /* The market remains usable when the private object is unavailable. */ }
  return new Response(null, { status: 204, headers })
}

export async function readPrivateMarketView(path: string, env: Record<string, string | undefined> = process.env): Promise<string | null | typeof temporarilyUnavailable> {
  if (!isMarketViewPath(path)) return null
  const source = path === marketFxViewPath ? env.ORNE_MARKET_FX_VIEW_URL : env.ORNE_DOMESTIC_STOCK_VIEW_URL
  const byteLimit = path === marketFxViewPath ? maxMarketFxViewBytes
    : path === domesticStockHistoryOhlcPath ? maxDomesticStockHistoryOhlcBytes
    : path === domesticStockHistoryPath ? maxDomesticStockHistoryBytes : maxDomesticStockViewBytes
  const token = env.ORNE_MARKET_FX_VIEW_TOKEN
  if (!source || !token) return null
  const url = new URL(source)
  const allowed = path === marketFxViewPath ? ['/_market-view/usd-krw']
    : ['/_market-view/domestic-stocks', '/_market-view/domestic-stocks-v2', '/_market-view/domestic-stocks-v3']
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !allowed.includes(url.pathname)) return null
  const api = env.ORNE_API_ORIGIN || env.VITE_API_BASE_URL
  if (api && new URL(api).origin !== url.origin) return null
  if (path === domesticStockHistoryPath) url.pathname = '/_market-view/domestic-stock-history'
  if (path === domesticStockHistoryOhlcPath) url.pathname = '/_market-view/domestic-stock-history-ohlc-v2'
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'text/html' },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2500),
  }).catch(() => null)
  if (!response) return temporarilyUnavailable
  if (isTemporaryMarketViewStatus(response.status)) {
    await response.body?.cancel()
    return temporarilyUnavailable
  }
  if (response.status !== 200 || !response.body ||
      Number(response.headers.get('content-length')) > byteLimit) {
    await response.body?.cancel()
    return null
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, sourceHtml = ''
  try {
    while (true) {
      const chunk = await reader.read().catch(() => null)
      if (!chunk) return temporarilyUnavailable
      if (chunk.done) return sourceHtml + decoder.decode()
      bytes += chunk.value.length
      if (bytes > byteLimit) {
        await reader.cancel()
        return null
      }
      sourceHtml += decoder.decode(chunk.value, { stream: true })
    }
  } finally { reader.releaseLock() }
}
