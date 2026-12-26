// Public service areas the operator opens or closes (API `site-status.features`). The server refuses
// closed areas itself; the web only hides their menus and explains direct visits.
export const siteFeatureKeys = ['market', 'practice', 'arena', 'account'] as const
export type SiteFeature = typeof siteFeatureKeys[number]
export type SiteFeatures = Record<SiteFeature, boolean>

export const siteFeatureLabels: Record<SiteFeature, string> = {
  market: '마켓', practice: '모의매매', arena: 'Arena', account: '로그인·회원 기능',
}
export const allFeaturesOpen: SiteFeatures = { market: true, practice: true, arena: true, account: true }

// A server without the field (before the area switches shipped) keeps today's behaviour: every area
// that maintenance does not close stays visible. Only an explicit false closes an area.
export function parseSiteFeatures(value: unknown): SiteFeatures {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return Object.fromEntries(siteFeatureKeys.map(key => [key, source[key] !== false])) as SiteFeatures
}

// Routes each area owns. Policy pages, the service introduction and admin stay outside every area.
export function featureForPath(path: string): SiteFeature | null {
  const normalized = path.replace(/\/+$/, '') || '/'
  if (/^\/practice$/.test(normalized)) return 'practice'
  if (/^\/(?:arena|competitions)(?:\/trade)?$/.test(normalized)) return 'arena'
  if (/^\/(?:me(?:\/(?:overview|account))?|friends|signup|calendar(?:\/[^/]+)?)$/.test(normalized)) return 'account'
  if (/^\/(?:markets(?:\/.*)?)?$/.test(normalized)) return 'market'
  return null
}
