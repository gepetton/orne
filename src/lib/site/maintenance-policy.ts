export const maintenanceAccessPath = (path: string) => {
  const normalized = path.replace(/\/+$/, '') || '/'
  return normalized === '/admin' || normalized.startsWith('/admin/') ||
    [
      '/login', '/auth/callback', '/signup', '/privacy', '/privacy-collection', '/terms', '/disclaimer', '/data-sources',
      '/licenses/lightweight-charts-LICENSE.txt', '/licenses/lightweight-charts-NOTICE.txt',
    ].includes(normalized)
}
