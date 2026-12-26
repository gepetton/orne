import { useLocation } from 'react-router-dom'

// The development server fills what the real server has not opened with examples; ?chat=off, ?holdings=off and ?reserved=off hide them.
export const devExamples = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test'
export function useDevExample(name: 'chat' | 'holdings' | 'reserved') {
  const { search } = useLocation()
  if (!devExamples) return false
  const asked = new URLSearchParams(search).get(name)
  try {
    if (asked) sessionStorage.setItem(`orne:dev-${name}`, asked)
    return sessionStorage.getItem(`orne:dev-${name}`) !== 'off'
  } catch { return asked !== 'off' }
}
