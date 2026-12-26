import fixture from '../data/home-overview.json' with { type: 'json' }
import type { Locale } from './market-data'

export interface OverviewItem {
  id: string
  kind: 'oil' | 'gas' | 'commodity' | 'pre-ipo' | 'stock'
  name: Record<Locale, string>
  pair?: string
  icon?: string
  unit?: string
  symbol?: string
}

export const indicators = fixture.indicators as OverviewItem[]
export const preIpo = fixture.preIpo as OverviewItem[]
