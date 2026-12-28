import { marketAsset } from '../detail-assets'
import { arenaPath, arenaTradePath, marketIdOf, marketPath, movedPath } from './page-paths'

const pages = new Set([
  '/', '/about', '/terms', '/privacy', '/privacy-collection', '/disclaimer', '/data-sources', '/login', '/signup', '/practice', arenaPath, arenaTradePath,
  '/calendar', '/friends', '/me', '/me/overview', '/me/account', '/settings',
])
/** Addresses that only lead on to another page. They count as that page, so a visit through them counts once. */
const leadsTo: Record<string, string> = { '/markets': '/', '/saved': '/', '/contact': '/', '/landing': '/about', '/landing2': '/about' }

/**
 * The address the visit count gets for a page, or null for a page it never hears of. Only known addresses
 * pass as they are: an id, or anything else someone put into an address, is not sent.
 */
export function visitPath(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (/^\/(admin|auth)(\/|$)/i.test(path)) return null
  const page = movedPath(path) ?? leadsTo[path] ?? path
  if (pages.has(page)) return page
  const id = marketIdOf(page)
  if (id) return marketAsset(id) ? marketPath(id) : '/markets/[id]'
  return /^\/calendar\/[^/]+$/.test(page) ? '/calendar/[id]' : '/[unknown]'
}

/** The whole address of an event without its query and hash, or null when it must not be sent. */
export function visitUrl(address: string): string | null {
  const { origin, pathname } = new URL(address), path = visitPath(pathname)
  return path && origin + path
}
