import { MemberApiError } from '../account/api'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/session'
import { arenaError, readArena, type Competition } from './api'

/** Query identity includes the member, so navigation/account changes never expose stale private data. */
export function useArenaRead<T>(path: string | null, privateRead = false, revisionKey = 0, keepPrevious = false, pollMs = 0,
  read: (path: string, privateRead: boolean, signal: AbortSignal) => Promise<T> = readArena) {
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot)
  const memberId = auth.user?.member.id
  const enabled = !!path && (!privateRead || !!memberId)
  const key = `${path}:${privateRead ? memberId : 'public'}`
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ key: string; revision: string; data?: T; error?: string; errorStatus?: number }>({ key: '', revision: '' })
  const reload = useCallback(() => setRevision(v => v + 1), [])
  const requestRevision = `${revision}:${revisionKey}`
  useEffect(() => {
    if (!enabled || !path) return
    const requestPath = path
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    async function load() {
      if (running || controller.signal.aborted || (pollMs > 0 && document.hidden)) return
      clearTimeout(timer); running = true
      try {
        const data = await read(requestPath, privateRead, controller.signal)
        if (!controller.signal.aborted) setState({ key, revision: requestRevision, data })
      } catch (e) {
        if (!controller.signal.aborted) setState(previous => ({ key, revision: requestRevision, data: keepPrevious && previous.key === key ? previous.data : undefined, error: arenaError(e), errorStatus: e instanceof MemberApiError ? e.status : undefined }))
      } finally {
        running = false
        if (pollMs > 0 && !controller.signal.aborted && !document.hidden) timer = setTimeout(() => { void load() }, pollMs)
      }
    }
    const visibility = () => { if (document.hidden) clearTimeout(timer); else void load() }
    if (pollMs > 0) document.addEventListener('visibilitychange', visibility)
    void load()
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visibility) }
  }, [path, privateRead, enabled, key, requestRevision, keepPrevious, pollMs, read])

  const current = state.key === key && state.revision === requestRevision ? state : undefined
  // The last finished read failed. Unlike `error`, it stays set while the next read is on its way.
  const failed = enabled && state.key === key && !!state.error
  return { failed, errorStatus: enabled ? current?.errorStatus : undefined, data: enabled ? current?.data ?? (keepPrevious && state.key === key ? state.data : undefined) : undefined, error: enabled ? current?.error : undefined, loading: enabled && !current, reload, memberId }
}

export function useCompetition(id: string | null) {
  const query = useArenaRead<Competition | { competition: Competition | null }>(id ? `/competitions/${encodeURIComponent(id)}` : '/competitions/current')
  const competition = query.data ? ('competition' in query.data ? query.data.competition : query.data) : null
  return { ...query, competition }
}
