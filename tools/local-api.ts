import type { IncomingMessage } from 'node:http'
import { Agent } from 'node:https'
import type { ProxyOptions } from 'vite'

/**
 * The dev server in front of the API, for a developer whose `.env.local` holds ORNE_SITE_DEV_KEY. The key joins
 * the request here, in Node: the page only learns that the API answers at its own address.
 */
export const localApiKeyHeader = 'X-Orne-Dev-Key'
const loopback = ['localhost', '127.0.0.1', '[::1]']

/** Where to send the page's API calls, or null to leave them as they are. */
export function localApiTarget(env: Record<string, string | undefined>): { target: string; key: string } | null {
  const key = env.ORNE_SITE_DEV_KEY?.trim()
  // The server wants 32 characters or more. A header takes visible ASCII only.
  if (!key || !/^[\x21-\x7e]{32,}$/.test(key)) return null
  try {
    const url = new URL(env.VITE_API_BASE_URL?.trim() ?? '')
    if (url.protocol !== 'https:' || url.href !== `${url.origin}/`) return null
    return { target: url.origin, key }
  } catch { return null }
}

/** Only a page of this very server may borrow the key: not another site, another local port or a rebound name. */
export function fromOwnPage({ headers, socket }: Pick<IncomingMessage, 'headers' | 'socket'>): boolean {
  const { host, origin } = headers
  if (!host || !socket.remoteAddress || !/^(?:::ffff:)?127\.|^::1$/.test(socket.remoteAddress)) return false
  let own: URL
  try { own = new URL(`http://${host}`) } catch { return false }
  if (own.host !== host.toLowerCase() || !loopback.includes(own.hostname)) return false
  const site = headers['sec-fetch-site']
  if (origin !== undefined && origin !== own.origin) return false
  if (site !== undefined && site !== 'same-origin') return false
  // A browser names itself in one of the two on every request a page makes.
  return origin !== undefined || site !== undefined
}

export function localApiProxy({ target, key }: { target: string; key: string }): Record<string, ProxyOptions> {
  return {
    '^/api/v1/': {
      target,
      changeOrigin: true,
      ws: true,
      // Without it every request would open its own TLS connection.
      agent: target.startsWith('https:') ? new Agent({ keepAlive: true }) : undefined,
      bypass: req => fromOwnPage(req) ? undefined : false,
      configure(proxy) {
        const prepare = (upstream: { setHeader(name: string, value: string): unknown; removeHeader(name: string): void }) => {
          for (const header of ['origin', 'referer', 'cookie']) upstream.removeHeader(header)
          upstream.setHeader(localApiKeyHeader, key)
        }
        proxy.on('proxyReq', prepare)
        proxy.on('proxyReqWs', prepare)
      },
    },
  }
}
