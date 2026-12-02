import { chartIndicators, readChartIndicators } from './chart-indicators'
import type { ChartIndicator } from './chart-indicators'

export interface IndicatorLine {
  label: string
  visible: boolean
  color: string
  width: 1 | 2 | 3
  downColor?: string
}
export interface IndicatorSettings {
  enabled: boolean
  parameters: Record<string, number>
  lines: Record<string, IndicatorLine>
}
export type ChartSettings = Record<ChartIndicator, IndicatorSettings>
export const chartSettingsKey = 'orne:chart-indicator-settings'
export const indicatorPalette = [
  { name: '빨강', color: '#d95a62' },
  { name: '주황', color: '#d9822b' },
  { name: '노랑', color: '#b68a00' },
  { name: '초록', color: '#29966a' },
  { name: '파랑', color: '#3579cb' },
  { name: '남색', color: '#505caa' },
  { name: '보라', color: '#9166b8' },
] as const
function nearestPaletteColor(color: string) {
  const rgb = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16))
  const source = rgb(color)
  const distance = (hex: string) => rgb(hex).reduce((sum, value, index) => sum + (value - source[index]) ** 2, 0)
  return indicatorPalette.reduce((best, item) => distance(item.color) < distance(best.color) ? item : best).color
}
const line = (label: string, color: string): IndicatorLine => ({ label, visible: true, color, width: 1 })
export const defaultChartSettings: ChartSettings = {
  sma: { enabled: true, parameters: { first: 5, second: 20, third: 60, fourth: 120 }, lines: { first: line('이평선 1', '#29966a'), second: line('이평선 2', '#d95a62'), third: line('이평선 3', '#d9822b'), fourth: line('이평선 4', '#9166b8') } },
  ema: { enabled: false, parameters: { period: 20 }, lines: { main: line('EMA', '#d9822b') } },
  bollinger: { enabled: false, parameters: { period: 20, deviation: 2 }, lines: { upper: line('상단선', '#505caa'), middle: line('중심선', '#3579cb'), lower: line('하단선', '#505caa') } },
  rsi: { enabled: false, parameters: { period: 14 }, lines: { main: line('RSI', '#9166b8'), upper: line('70 기준선', '#505caa'), lower: line('30 기준선', '#505caa') } },
  macd: { enabled: false, parameters: { fast: 12, slow: 26, signal: 9 }, lines: { main: line('MACD', '#3579cb'), signal: line('시그널', '#d9822b'), histogram: { ...line('히스토그램', '#d95a62'), downColor: '#3579cb' } } },
}
export function validParameter(key: string, value: number) {
  return Number.isFinite(value) && (key === 'deviation' ? value >= .1 && value <= 5 : Number.isInteger(value) && value >= 1 && value <= 300)
}
export function isIndicatorVisible(settings: IndicatorSettings) {
  return settings.enabled && Object.values(settings.lines).some(item => item.visible)
}
export function insufficientIndicator(id: ChartIndicator, settings: IndicatorSettings, count: number) {
  const { parameters: p, lines } = settings
  if (!isIndicatorVisible(settings)) return false
  if (id === 'sma') return Object.entries(lines).some(([key, item]) => item.visible && count < p[key])
  if (id === 'macd') return count < p.slow + ((lines.signal.visible || lines.histogram.visible) ? p.signal - 1 : 0)
  return count < p.period + (id === 'rsi' ? 1 : 0)
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
export function readChartSettings(): ChartSettings {
  const result = structuredClone(defaultChartSettings)
  const legacy = readChartIndicators()
  for (const { id } of chartIndicators) result[id].enabled = legacy.includes(id)
  try {
    const raw = record(JSON.parse(localStorage.getItem(chartSettingsKey) ?? 'null'))
    for (const { id } of chartIndicators) {
      const saved = record(raw[id])
      const target = result[id]
      if (typeof saved.enabled === 'boolean') target.enabled = saved.enabled
      const parameters = record(saved.parameters)
      for (const key of Object.keys(target.parameters)) {
        if (typeof parameters[key] === 'number' && validParameter(key, parameters[key])) target.parameters[key] = parameters[key]
      }
      if (id === 'macd' && target.parameters.fast >= target.parameters.slow) target.parameters = { ...defaultChartSettings.macd.parameters }
      const lines = record(saved.lines)
      for (const [key, item] of Object.entries(target.lines)) {
        const value = record(lines[key])
        if (typeof value.visible === 'boolean') item.visible = value.visible
        for (const field of ['color', 'downColor'] as const) {
          if (typeof value[field] === 'string' && /^#[0-9a-f]{6}$/i.test(value[field]) && field in item) item[field] = nearestPaletteColor(value[field])
        }
        if (value.width === 1 || value.width === 2 || value.width === 3) item.width = value.width
      }
    }
  } catch { /* Preserve defaults or legacy toggles when storage cannot be read. */ }
  return result
}
