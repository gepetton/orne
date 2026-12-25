import { useLocation, useNavigate } from 'react-router-dom'

/** The open filing lives in the address, so a reload keeps it and going back closes it. */
export function useOpenFiling() {
  const location = useLocation(), navigate = useNavigate()
  const search = (id?: string) => {
    const params = new URLSearchParams(location.search)
    if (id) params.set('filing', id)
    else params.delete('filing')
    return params.size ? `?${params}` : ''
  }
  const close = () => {
    if (location.state?.filing) void navigate(-1)
    else void navigate({ search: search() }, { replace: true, state: { preserveScroll: true } })
  }
  return { id: new URLSearchParams(location.search).get('filing'), search, close }
}
