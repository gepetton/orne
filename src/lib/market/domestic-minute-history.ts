import { useEffect, useMemo, useRef, useState } from 'react'
import { apiOrigin } from '../auth/client'
import { retryAfterMs } from '../retry-after'
import {
  domesticKrwHistoryPath, domesticMinuteHistoryPath, parseDomesticMinutePage,
  publicDomesticKrwHistoryPath, publicDomesticMinuteHistoryPath, type SampledCandle,
} from './domestic-stock-view-format'
import { fetchMarketView } from './fetch-market-view'

type Archive = {
  instrument: string; bars: SampledCandle[]; nextBefore: number | null; loading: boolean; error?: string
}
const emptyBars: SampledCandle[] = []
let nextHistoryAttemptAt = 0
const mergeBars = (earlier: SampledCandle[], later: SampledCandle[]) =>
  [...new Map([...earlier, ...later].map(bar => [bar.time, bar])).values()].sort((a, b) => a.time - b.time)

export async function readDomesticMinutePage(instrument: string, before: number, unified: boolean, signal: AbortSignal) {
  if (Date.now() < nextHistoryAttemptAt) throw new Error('Minute history unavailable')
  const query = new URLSearchParams({ instrument, before: String(before) })
  const response = import.meta.env.DEV
    ? await fetchMarketView(`${unified ? domesticKrwHistoryPath : domesticMinuteHistoryPath}?${query}`, signal, 'application/json')
    : await fetch(new URL(`${unified ? publicDomesticKrwHistoryPath : publicDomesticMinuteHistoryPath}?${query}`, apiOrigin ?? undefined), {
      headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer', signal,
    })
  if (response.status === 429) {
    nextHistoryAttemptAt = Math.max(nextHistoryAttemptAt, Date.now() + (retryAfterMs(response.headers.get('Retry-After')) ?? 60_000))
  }
  if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel()
    throw new Error('Minute history unavailable')
  }
  const page = parseDomesticMinutePage(await response.json(), instrument, before)
  if (!page) throw new Error('Invalid minute history')
  return page
}

export function useDomesticMinuteHistory(instrument?: string, live = emptyBars, unified = false) {
  const [archive, setArchive] = useState<Archive>()
  const request = useRef<AbortController | null>(null)
  const previous = useRef({ instrument, live })
  const current = archive?.instrument === instrument ? archive : undefined
  const archivedBars = current?.bars
  const bars = useMemo(() => archivedBars ? mergeBars(archivedBars, live) : live, [archivedBars, live])
  const nextBefore = current ? current.nextBefore : live[0]?.time ?? null

  useEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [instrument])

  useEffect(() => {
    const old = previous.current
    previous.current = { instrument, live }
    const first = live[0]
    if (!first || old.instrument !== instrument) return
    const movedOutOfWindow = old.live.filter(bar => bar.time < first.time)
    if (!movedOutOfWindow.length) return
    // oxlint-disable-next-line react/set-state-in-effect -- Retain the viewed window when the live feed drops older minutes.
    setArchive(old => old && old.instrument === instrument
      ? { ...old, bars: mergeBars(old.bars, movedOutOfWindow) } : old)
  }, [instrument, live])

  async function more() {
    if (!instrument || nextBefore === null || request.current || Date.now() < nextHistoryAttemptAt) return
    const controller = new AbortController()
    request.current = controller
    setArchive({ instrument, bars: current?.bars ?? live, nextBefore, loading: true })
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
      const page = await readDomesticMinutePage(instrument, nextBefore, unified, signal)
      signal.throwIfAborted()
      setArchive(old => old?.instrument === instrument ? {
        instrument, bars: mergeBars(page.bars, old.bars), nextBefore: page.nextBefore, loading: false,
      } : old)
    } catch {
      if (!controller.signal.aborted) setArchive(old => old?.instrument === instrument ? {
        ...old, loading: false, error: '이전 차트를 불러오지 못했습니다.',
      } : old)
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  return {
    bars, approximate: bars.some(bar => bar.approximate),
    history: { nextBefore: nextBefore === null ? null : String(nextBefore), loading: !!current?.loading,
      error: current?.error, manual: true, more },
  }
}
