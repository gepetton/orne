import { useEffect, useState } from 'react'
import { memberApi, MemberApiError, memberError } from '../account/api'
import { personalPath, personalError, type Page } from './api'
import { subscribePersonalNotices } from './private-socket'
export function usePersonalAccount(revision: number) {
  const [state, setState] = useState<{ revision: number; status: 'loading' | 'ready' | 'error'; error?: string }>({ revision, status: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    async function prepare() {
      try {
        try { await memberApi(personalPath, { signal: controller.signal }) }
        catch (error) {
          if (controller.signal.aborted) return
          if (!(error instanceof MemberApiError) || error.status !== 404 || error.code !== 'RESOURCE_NOT_FOUND') throw error
          // The server opens at most one account per member. Retry always reads first.
          await memberApi(personalPath, { method: 'POST', body: {}, signal: controller.signal })
        }
        if (!controller.signal.aborted) setState({ revision, status: 'ready' })
      } catch (error) {
        if (!controller.signal.aborted) setState({ revision, status: 'error', error: memberError(error) })
      }
    }
    void prepare()
    return () => controller.abort()
  }, [revision])
  return state.status === 'error' && state.revision !== revision ? { ...state, status: 'loading' as const, error: undefined } : state
}
/** Refresh all requested pages as one snapshot so fills cannot leave stale rows on later pages. */
export function usePersonalPage<T>(suffix: string | null, revision: number, pollMs = 0) {
  type State = { key: string; items: T[]; next: string | number | null; error?: string; loading: boolean; refreshing: boolean }
  const [state, setState] = useState<State>({ key: '', items: [], next: null, loading: true, refreshing: false })
  const [pages, setPages] = useState(1), [retry, setRetry] = useState(0)
  useEffect(() => {
    if (suffix === null) return
    const pageSuffix = suffix
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    async function load() {
      if (running || controller.signal.aborted || (pollMs > 0 && document.hidden)) return
      clearTimeout(timer); running = true
      setState(current => ({ ...current, refreshing: true }))
      try {
        const items: T[] = [], seen = new Set<string>()
        let next: string | number | null = null
        for (let index = 0; index < pages; index++) {
          const query = new URLSearchParams({ limit: '50' })
          if (next !== null) query.set('after', String(next))
          const data = await memberApi<Page<T>>(`${personalPath}/${pageSuffix}?${query}`, { signal: controller.signal })
          if (controller.signal.aborted) return
          items.push(...data.items); next = data.nextCursor
          if (next === null) break
          if (seen.has(String(next))) throw new Error('REPEATED_CURSOR')
          seen.add(String(next))
        }
        if (!controller.signal.aborted) setState({ key: pageSuffix, items, next, loading: false, refreshing: false })
      } catch (error) {
        if (!controller.signal.aborted) setState(current => ({ key: pageSuffix, items: current.key === pageSuffix ? current.items : [], next: current.key === pageSuffix ? current.next : null, loading: false, refreshing: false, error: error instanceof MemberApiError ? personalError(error) : '내역을 갱신하지 못했습니다. 마지막으로 받은 내역을 표시합니다.' }))
      } finally {
        running = false
        if (pollMs > 0 && !controller.signal.aborted && !document.hidden) timer = setTimeout(() => { void load() }, pollMs)
      }
    }
    const visibility = () => { if (document.hidden) clearTimeout(timer); else void load() }
    if (pollMs > 0) document.addEventListener('visibilitychange', visibility)
    void load()
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visibility) }
  }, [suffix, revision, pages, retry, pollMs])
  const current = state.key === suffix ? state : { items: [] as T[], next: null, loading: true, refreshing: false, error: undefined }
  return { ...current, more: () => { if (current.next !== null && !current.loading && !current.refreshing) { setState(s => ({ ...s, loading: true })); setPages(n => n + 1) } }, retry: () => { setState(s => ({ ...s, error: undefined, loading: true })); setRetry(n => n + 1) } }
}

/**
 * Member channel state for the practice workspace. `version` grows after each pushed notice and on
 * every (re)connection, so pages reread their REST snapshot; `live` lets them poll less often.
 */
export function usePersonalNotices() {
  const [state, setState] = useState({ live: false, version: 0 })
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    // A fill sends order and position notices together; reread once.
    const reread = () => { clearTimeout(timer); timer = setTimeout(() => setState(current => ({ ...current, version: current.version + 1 })), 250) }
    const stop = subscribePersonalNotices(notice => {
      if (notice === 'down') setState(current => current.live ? { ...current, live: false } : current)
      else {
        if (notice === 'live') setState(current => current.live ? current : { ...current, live: true })
        reread()
      }
    })
    return () => { clearTimeout(timer); stop() }
  }, [])
  return state
}
