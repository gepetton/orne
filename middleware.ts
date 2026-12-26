import { next } from '@vercel/functions'
import { maintenanceAccessPath } from './src/lib/site/maintenance-policy.js'
import { readSiteStatus } from './src/lib/site/site-status.js'
import { maintenanceHtml } from './edge/maintenance-document.js'
import { isMarketViewPath, marketViewResponse, readPrivateMarketView, temporarilyUnavailable } from './edge/market-fx-view.js'
import { isTemporaryMarketViewStatus } from './src/lib/market/domestic-stock-view-format.js'

export const config = { runtime: 'nodejs' }
const headers = { 'Cache-Control': 'no-store', 'Retry-After': '60' }
const noIndex = { 'X-Robots-Tag': 'noindex, nofollow' }
const privatePage = /^\/(?:admin|auth|login|signup|me|friends|saved|settings|practice|arena|competitions|calendar|landing2?|maintenance\.html)(?:\/|$)/i
export default async function middleware(request: Request) {
  const { pathname } = new URL(request.url)
  if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return next()
  const pageHeaders = privatePage.test(pathname) ? noIndex : undefined
  // Auth remains available, but /admin data and mutations still require server-side admin authorization.
  if (maintenanceAccessPath(pathname) || /^\/assets\/.+\.(?:js|css|png|svg|jpg|jpeg|webp|woff2?|webm|mp4)$|^\/tokens\/[a-z-]+\.css$/.test(pathname)) return next({ headers: pageHeaders })
  const origin = process.env.ORNE_API_ORIGIN ?? process.env.VITE_API_BASE_URL ?? ''
  if (isMarketViewPath(pathname)) {
    return marketViewResponse(new URL(request.url), request.method, request.headers,
      async () => {
        const { maintenance, failure } = await readSiteStatus(origin)
        if (failure === 'network' || (typeof failure === 'number' && isTemporaryMarketViewStatus(failure))) return temporarilyUnavailable
        return maintenance ? null : readPrivateMarketView(pathname)
      }, request.body !== null)
  }
  const { maintenance, features, chat, failure } = await readSiteStatus(origin)
  const unavailable = failure !== undefined
  // Area visibility rides along for the browser; closed-area pages are explained in the app and
  // refused by the API, so routing here stays maintenance-only.
  if (pathname === '/site-status.json') return Response.json(features ? { maintenance, unavailable, features, ...(chat && { chat }) } : { maintenance, unavailable }, { status: unavailable ? 503 : 200, headers: { ...headers, ...noIndex } })
  if (!maintenance) return next({ headers: pageHeaders })
  return new Response(request.method === 'HEAD' ? null : maintenanceHtml, {
    status: 503, headers: { ...headers, ...pageHeaders, 'Content-Type': 'text/html; charset=utf-8' },
  })
}
