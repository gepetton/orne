export function fetchMarketView(path: string, signal: AbortSignal, accept = 'text/html') {
  const mobilePreview = import.meta.env.DEV && import.meta.env.ORNE_MOBILE_PREVIEW
  const headers = new Headers({ Accept: accept })
  if (mobilePreview) headers.set('X-Orne-Market-View', '1')
  return fetch(path, {
    method: 'GET', mode: 'same-origin', credentials: 'omit', cache: 'no-store', redirect: 'error',
    referrerPolicy: mobilePreview ? 'origin' : 'no-referrer', headers, signal,
  })
}
