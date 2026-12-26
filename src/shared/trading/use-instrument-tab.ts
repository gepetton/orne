import { useState } from 'react'
import { boardGroupOf, type BoardGroup } from '../../features/market/board-groups'

export type InstrumentTab = 'all' | BoardGroup
const labels: [BoardGroup, string][] = [['domestic', '국내'], ['overseas', '미국'], ['etf', 'ETF'], ['commodities', '원자재'], ['crypto', '가상자산']]
const key = 'orne:instrument-tab'
const saved = () => { try { return (sessionStorage.getItem(key) ?? 'all') as InstrumentTab } catch { return 'all' } }

/**
 * The group chosen over the instruments, by the groups of the market. This browser tab remembers it for practice and the Arena.
 * Only groups with an instrument have a tab. While `reading`, the chosen one keeps its tab: its instruments may be on a later page.
 */
export function useInstrumentTab(instrumentIds: readonly (string | undefined)[], reading: boolean) {
  const [chosen, setChosen] = useState(saved)
  const groups = instrumentIds.map(id => id === undefined ? undefined : boardGroupOf(id))
  const shown = labels.filter(([group]) => groups.includes(group) || (reading && group === chosen))
  // One group alone is the same as all.
  const tabs = shown.length < 2 && !reading ? [] : [{ id: 'all' as const, label: '전체' }, ...shown.map(([id, label]) => ({ id, label }))]
  const tab = tabs.some(item => item.id === chosen) ? chosen : 'all'
  const choose = (next: InstrumentTab) => {
    setChosen(next)
    try { sessionStorage.setItem(key, next) } catch { /* It still filters until the page is left. */ }
  }
  return { tabs, tab, choose, has: (index: number) => tab === 'all' || groups[index] === tab }
}
