import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { siteOrigin } from '../../lib/site/page-meta'
import { visitPath, visitUrl } from '../../lib/site/visit-path'

/**
 * Counts each page once with Vercel Web Analytics, only on the public site: not in development, a local build or a
 * preview deployment. The page works the same when a blocker stops the import or the script.
 */
export function VisitCount() {
  const path = visitPath(useLocation().pathname)
  useEffect(() => {
    if (!import.meta.env.PROD || !path || location.origin !== siteOrigin) return
    void import('@vercel/analytics').then(({ inject, pageview }) => {
      // The script would follow the history by itself and miss replaced addresses, so each page is told to it here.
      inject({ mode: 'production', disableAutoTrack: true, beforeSend: event => { const url = visitUrl(event.url); return url ? { ...event, url } : null } })
      pageview({ route: path, path })
    }).catch(() => {})
  }, [path])
  return null
}
