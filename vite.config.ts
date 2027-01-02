import { open } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { request as requestHttps } from 'node:https'
import { BlockList } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import { maxMarketFxViewBytes } from './src/lib/market/market-fx-view-format.js'
import {
  domesticKrwHistoryPath, domesticMinuteHistoryPath, domesticMinuteQuery,
} from './src/lib/market/domestic-stock-view-format.js'
import { localApiProxy, localApiTarget } from './tools/local-api.js'
import { pageHtml } from './tools/page-html.js'
import { isMarketViewPath, marketFxViewPath, marketViewRequestError, marketViewResponse, readPrivateMarketView } from './edge/market-fx-view.js'

async function readLocalFxView(path: string) {
  const file = await open(path, 'r')
  try {
    if (!(await file.stat()).isFile()) return null
    const buffer = Buffer.alloc(maxMarketFxViewBytes + 1)
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
    if (bytesRead > maxMarketFxViewBytes) return null
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead))
  } finally { await file.close() }
}

// Minute-bar history over the relay lane. The SSE streams were removed on 2026-12-18.
const domesticFeedTargets = new Map([
  [domesticMinuteHistoryPath, '/_market-view/domestic-stock-minute-bars'],
  [domesticKrwHistoryPath, '/_market-view/domestic-krw-minute-bars'],
])

function proxyDomesticStockFeed(env: Record<string, string>, res: ServerResponse, target: string, query: URLSearchParams) {
  function unavailable() {
    if (res.destroyed || res.writableEnded) return
    if (!res.headersSent) res.writeHead(503, { 'Cache-Control': 'no-store' })
    res.end()
  }
  const token = env.ORNE_MARKET_FX_VIEW_TOKEN
  let origin: URL
  try { origin = new URL(env.VITE_API_BASE_URL ?? '') }
  catch { return unavailable() }
  if (!token || !origin || origin.protocol !== 'https:' || origin.href !== origin.origin + '/') return unavailable()
  const upstreamUrl = new URL(target, origin)
  upstreamUrl.search = query.toString()
  const contentType = 'application/json'
  const upstream = requestHttps(upstreamUrl, {
    headers: { Accept: contentType, Authorization: `Bearer ${token}` },
  }, response => {
    if (response.statusCode === 429) {
      response.resume()
      const delay = response.headers['retry-after']
      res.writeHead(429, { 'Cache-Control': 'no-store', ...(delay && { 'Retry-After': delay }) }).end()
      return
    }
    if (response.statusCode !== 200 || response.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== contentType
      || Number(response.headers['content-length']) > 65_536) {
      response.destroy()
      unavailable()
      return
    }
    res.writeHead(200, {
      'Content-Type': contentType, 'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
    })
    res.flushHeaders()
    response.on('error', unavailable)
    response.on('aborted', unavailable)
    response.pipe(res)
  })
  upstream.on('error', unavailable)
  upstream.setTimeout(5_000, () => { upstream.destroy(); unavailable() })
  res.once('close', () => upstream.destroy())
  upstream.end()
}

function privateMarketViews(env: Record<string, string>, development: boolean, mobilePreview: boolean, httpsPreviewHost?: string): Plugin {
  const tailnet = new BlockList()
  tailnet.addSubnet('100.64.0.0', 10, 'ipv4')
  const middleware: Connect.NextHandleFunction = async (req, res, next) => {
    const target = req.url ?? ''
    const path = target.replace(/\?.*$/, '')
    const feedTarget = development ? domesticFeedTargets.get(path) : undefined
    if (!path || (!feedTarget && !isMarketViewPath(path))) return next()
    const url = new URL(target, 'http://localhost')
    const requestHeaders = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) requestHeaders.set(name, Array.isArray(value) ? value.join(',') : value)
    }
    if (req.headers.host) url.host = req.headers.host
    const { localAddress, localPort, remoteAddress } = req.socket
    const mobileView = mobilePreview && localPort === 5175 && !!localAddress && !!remoteAddress &&
      tailnet.check(localAddress) && tailnet.check(remoteAddress) && req.headers.host === `${localAddress}:${localPort}`
    const servedView = httpsPreviewHost && req.headers.host === httpsPreviewHost &&
      localAddress === '127.0.0.1' && remoteAddress === '127.0.0.1'
    if (servedView) url.protocol = 'https:'
    if (!mobileView && !servedView && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      res.writeHead(403, { 'Cache-Control': 'no-store' }).end()
      return
    }
    const read = () => {
      if (path === marketFxViewPath && (env.ORNE_MARKET_FX_VIEW_FILE || !env.ORNE_MARKET_FX_VIEW_URL)) {
        return readLocalFxView(env.ORNE_MARKET_FX_VIEW_FILE || join(homedir(), '.cache/orne/market-fx-view.html'))
      }
      return readPrivateMarketView(path, env)
    }
    const cursor = feedTarget ? domesticMinuteQuery(url.searchParams, path === domesticKrwHistoryPath) : null
    const response = feedTarget
      ? marketViewRequestError(url, req.method ?? '', requestHeaders, false, mobileView, url.pathname === path && cursor !== null, true)
      : await marketViewResponse(url, req.method ?? '', requestHeaders, read, false, mobileView)
    if (!response && feedTarget && cursor) {
      return proxyDomesticStockFeed(env, res, feedTarget, new URLSearchParams({ instrument: cursor.instrument, before: String(cursor.before) }))
    }
    if (!response) return next()
    res.statusCode = response.status
    response.headers.forEach((value, name) => res.setHeader(name, value))
    res.end(await response.text())
  }

  return {
    name: 'private-market-views',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) },
  }
}

/** An API address no rule above serves would otherwise come back as the page itself, with a 200. */
const unknownApiPaths: Plugin = {
  name: 'unknown-api-paths',
  configureServer(server) {
    // After the proxy; by then the page fallback has already rewritten `url`.
    return () => {
      server.middlewares.use((req, res, next) => {
        if (!req.originalUrl?.startsWith('/api/')) return next()
        res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end('{"code":"NOT_SERVED_IN_DEVELOPMENT"}')
      })
    }
  },
}

export default defineConfig(({ command, mode }) => {
  const browserTest = mode === 'browser-test'
  const env = browserTest ? {} : loadEnv(mode, process.cwd(), ['ORNE_MARKET_FX_VIEW_', 'ORNE_DOMESTIC_STOCK_VIEW_URL', 'ORNE_SITE_DEV_KEY', 'VITE_API_BASE_URL'])
  const development = command === 'serve' && mode === 'development'
  const mobilePreview = development && process.env.ORNE_MOBILE_PREVIEW === '1'
  // A phone on the preview is not this computer: it never gets the key.
  const localApi = development && !mobilePreview ? localApiTarget(env) : null
  const previewHost = mobilePreview ? process.env.ORNE_MOBILE_PREVIEW_HTTPS_HOST : undefined
  if (previewHost && !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.ts\.net$/.test(previewHost)) {
    throw new Error('ORNE_MOBILE_PREVIEW_HTTPS_HOST must be an exact Tailscale DNS hostname')
  }
  const publicMarketPaths = '^/api/v1/(site-status|indices/kospi-estimate|fx/reference-rates|macro/snapshot|macro/series/[a-z0-9-]+/observations|market-display/day-lines|market-display/domestic-krw/quotes|news(/[0-9a-f-]{36})?|instruments|instruments/reference-prices|instruments/(binance|bitget)(%3A|:)[A-Z0-9]+/(reference-price|reference-bars|candles)|competitions(/[A-Za-z0-9%:._~-]+)*)(\\?|$)'
  return {
    envDir: browserTest ? false : undefined,
    define: {
      'import.meta.env.ORNE_MOBILE_PREVIEW': JSON.stringify(mobilePreview),
      'import.meta.env.ORNE_LOCAL_API': JSON.stringify(localApi !== null),
    },
    plugins: [
      {
        name: 'per-server-dependency-cache',
        apply: 'serve',
        config(config) {
          // Concurrent Vite servers must not replace each other's optimized chart dependency.
          return { cacheDir: `node_modules/.vite-${config.server?.port ?? 5174}` }
        },
      },
      {
        name: 'orne-style-layer-order',
        transformIndexHtml: {
          order: 'pre',
          handler() {
            // Stylesheet chunks load in a different order in a build, so declare one order for both.
            return [{
              tag: 'style',
              children: '@layer properties, theme, base, components, feature-components, utilities;',
              injectTo: 'head-prepend',
            }]
          },
        },
      },
      react(), tailwindcss(), pageHtml(), !browserTest && privateMarketViews(env, development, mobilePreview, previewHost), development && unknownApiPaths,
    ],
    server: {
      host: '127.0.0.1', port: 5174, strictPort: true,
      allowedHosts: previewHost ? [previewHost] : undefined,
      proxy: mobilePreview ? {
        [publicMarketPaths]: {
          target: env.VITE_API_BASE_URL,
          changeOrigin: true,
          bypass: req => req.method === 'GET' ? undefined : false,
          configure(proxy) {
            proxy.on('proxyReq', upstream => {
              for (const header of ['origin', 'referer', 'authorization', 'cookie']) upstream.removeHeader(header)
            })
          },
        },
        // The public display socket. The API treats a handshake without Origin as same-origin, and
        // its member messages check their own bearer, so the relay forwards no browser identity.
        '^/api/v1/ws(\\?|$)': {
          target: env.VITE_API_BASE_URL,
          changeOrigin: true,
          ws: true,
          bypass: req => req.method === 'GET' ? undefined : false,
          configure(proxy) {
            proxy.on('proxyReqWs', upstream => {
              for (const header of ['origin', 'referer', 'authorization', 'cookie']) upstream.removeHeader(header)
            })
          },
        },
      } : localApi ? localApiProxy(localApi) : undefined,
    },
  }
})
