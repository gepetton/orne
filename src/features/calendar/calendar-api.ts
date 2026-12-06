import { useEffect, useState } from 'react'
import { apiOrigin } from '../../lib/auth/client'
import { publicFetch } from '../../lib/market/public-data'

export type Release = {
  id: string; title: string; scheduledAt: string | null
  scheduledDate: string; scheduledEndDate: string; sourceTimezone: string
  timePrecision: 'minute' | 'date'; country: string; status: string
  sourceUrl: string; attribution: string; referencePeriod: string | null
  retrievedAt: string; revision: number
}
export const kstDay = (date: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
export const releaseDay = (event: Release) => event.scheduledAt ? kstDay(new Date(event.scheduledAt)) : event.scheduledDate
export const releaseTime = (event: Release) => event.scheduledAt
  ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(event.scheduledAt))
  : '시각 미정'
export const releaseStatus = (event: Release) => event.status === 'cancelled' ? '취소' : event.status === 'rescheduled' ? '일정 변경' : '공식 일정'
export function useCalendarApi<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path: '' })
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        if (!apiOrigin) throw new Error('API 연결 설정이 필요합니다.')
        const response = await publicFetch(apiOrigin, path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
        if (!response.ok) throw new Error(response.status === 404 ? '일정을 찾을 수 없습니다.' : '일정을 불러오지 못했습니다.')
        const data = await response.json() as T
        if (!controller.signal.aborted) setState({ path, data })
      } catch (error) {
        if (!controller.signal.aborted) setState({ path, error: error instanceof Error && error.name === 'Error' ? error.message : '일정을 불러오지 못했습니다.' })
      }
    }
    void load()
    return () => controller.abort()
  }, [path, attempt])
  return { data: state.path === path ? state.data : undefined, error: state.path === path ? state.error : undefined,
    retry: () => { setState({ path: '' }); setAttempt(value => value + 1) } }
}
