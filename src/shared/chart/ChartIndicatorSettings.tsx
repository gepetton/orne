import { useId, useState } from 'react'
import { chartIndicators } from '../../lib/chart-indicators'
import type { ChartIndicator } from '../../lib/chart-indicators'
import { defaultChartSettings, indicatorPalette, validParameter } from '../../lib/chart-indicator-settings'
import type { ChartSettings, IndicatorLine, IndicatorSettings } from '../../lib/chart-indicator-settings'

function NumberSetting({ label, value, parameter, onCommit, relationError }: { label: string; value: number; parameter: string; onCommit: (value: number) => boolean; relationError?: string }) {
  const [draft, setDraft] = useState(String(value))
  const [error, setError] = useState('')
  function commit() {
    const number = Number(draft)
    if (!draft.trim() || !validParameter(parameter, number)) { setError(parameter === 'deviation' ? '0.1~5 사이로 입력하세요.' : '1~300 사이 정수를 입력하세요.'); return }
    if (!onCommit(number)) { setError(relationError ?? '기간을 확인하세요.'); return }
    setError('')
  }
  return <label className="indicator-number"><span>{label}</span><input type="number" aria-label={label} aria-invalid={!!error} value={draft} min={parameter === 'deviation' ? .1 : 1} max={parameter === 'deviation' ? 5 : 300} step={parameter === 'deviation' ? .1 : 1} onChange={event => { setDraft(event.target.value); setError('') }} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit() } }} />{error && <small role="alert">{error}</small>}</label>
}

const lineName = (indicator: string, name: string) => name.startsWith(indicator) ? name : `${indicator} ${name}`

const parameterNames: Record<string, string> = { period: '기간', deviation: '표준편차 배수', fast: '단기', slow: '장기', signal: '시그널 기간' }

export default function ChartIndicatorSettings({ value, onChange }: { value: ChartSettings; onChange: (value: ChartSettings) => void }) {
  const [selected, setSelected] = useState<ChartIndicator | null>('sma')
  const paletteId = useId()
  const [openColor, setOpenColor] = useState<string | null>(null)
  const [resetVersion, setResetVersion] = useState(0)
  function reset(id?: ChartIndicator) {
    onChange(id ? { ...value, [id]: { ...structuredClone(defaultChartSettings[id]), enabled: value[id].enabled } } : structuredClone(defaultChartSettings))
    setResetVersion(current => current + 1)
  }
  return <div className="candle-indicator-menu">
    <header><strong>차트 지표</strong><button onClick={() => reset()}>전체 초기화</button></header>
    <div className="indicator-settings-list" key={resetVersion}>
      {chartIndicators.map(({ id, label }) => {
        const config: IndicatorSettings = value[id]
        const expanded = selected === id
        const disclosure = expanded ? '접기' : '펼치기'
        const update = (patch: Partial<IndicatorSettings>) => onChange({ ...value, [id]: { ...config, ...patch } })
        const updateLine = (key: string, patch: Partial<IndicatorLine>) => {
          const item = config.lines[key]
          if (item) update({ lines: { ...config.lines, [key]: { ...item, ...patch } } })
        }
        function updateParameter(key: string, number: number) {
          const parameters = { ...config.parameters, [key]: number }
          if (id === 'macd' && (parameters.fast === undefined || parameters.slow === undefined || parameters.fast >= parameters.slow)) return false
          update({ parameters }); return true
        }
        return <section key={id} className="indicator-setting-section">
          <div className="indicator-setting-heading">
            <button type="button" aria-label={`${label} 설정 ${disclosure}`} aria-expanded={expanded} onClick={() => setSelected(expanded ? null : id)}>
              <span>{label}</span><small>{id === 'sma' ? 'SMA' : id === 'ema' ? '지수이동평균' : ''}</small>
              <span className="indicator-disclosure">{disclosure}</span>
            </button>
            <input className="indicator-switch" type="checkbox" role="switch" aria-label={label} checked={config.enabled} onChange={event => update({ enabled: event.target.checked })} />
          </div>
          {expanded && <div className="indicator-setting-body">
            {id !== 'sma' && <div className="indicator-parameters">{Object.entries(config.parameters).map(([key, number]) => <NumberSetting key={`${key}-${number}`} label={`${label} ${parameterNames[key]}`} value={number} parameter={key} relationError="단기는 장기보다 짧게 설정하세요." onCommit={next => updateParameter(key, next)} />)}</div>}
            <div className={`indicator-line-head ${id === 'sma' ? 'has-period' : ''}`} aria-hidden="true"><span>표시</span>{id === 'sma' && <span>기간</span>}<span>색상</span><span>두께</span></div>
            {Object.entries(config.lines).map(([key, item]) => <div className={`indicator-line-row ${id === 'sma' ? 'has-period' : ''}`} key={key}>
              <label className="indicator-line-toggle"><input type="checkbox" aria-label={`${lineName(label, item.label)} 표시`} checked={item.visible} onChange={event => updateLine(key, { visible: event.target.checked })} /><span>{item.label}</span></label>
              {id === 'sma' && config.parameters[key] !== undefined && <NumberSetting key={config.parameters[key]} label={`${item.label} 기간`} value={config.parameters[key]} parameter={key} onCommit={next => updateParameter(key, next)} />}
              <div className="indicator-line-colors">{(['color', ...(item.downColor ? ['downColor'] : [])] as ('color' | 'downColor')[]).map(field => {
                const name = `${lineName(label, item.label)} 색상${item.downColor ? field === 'color' ? ' 양수' : ' 음수' : ''}`
                const colorKey = `${id}-${key}-${field}`
                return <button key={field} className="indicator-color-trigger" aria-label={name} aria-expanded={openColor === colorKey} aria-controls={`${paletteId}-${colorKey}`} onClick={() => setOpenColor(openColor === colorKey ? null : colorKey)}><span style={{ backgroundColor: item[field] }} /></button>
              })}</div>
              {key !== 'histogram' ? <select aria-label={`${lineName(label, item.label)} 두께`} value={item.width} onChange={event => updateLine(key, { width: Number(event.target.value) as 1 | 2 | 3 })}>{[1, 2, 3].map(width => <option key={width} value={width}>{width}px</option>)}</select> : <span className="indicator-histogram-label">막대</span>}
              {(['color', ...(item.downColor ? ['downColor'] : [])] as ('color' | 'downColor')[]).map(field => {
                const colorKey = `${id}-${key}-${field}`
                if (openColor !== colorKey) return null
                const name = `${lineName(label, item.label)} 색상${item.downColor ? field === 'color' ? ' 양수' : ' 음수' : ''}`
                return <fieldset className="indicator-color-palette" id={`${paletteId}-${colorKey}`} key={field}><legend>{name}</legend>{indicatorPalette.map(entry => <label key={entry.color}><input type="radio" name={`${paletteId}-${colorKey}`} aria-label={entry.name} checked={item[field] === entry.color} onChange={() => updateLine(key, { [field]: entry.color })} /><span style={{ backgroundColor: entry.color }} /></label>)}</fieldset>
              })}
            </div>)}
            <footer><button onClick={() => reset(id)}>{label} 초기화</button></footer>
          </div>}
        </section>
      })}
    </div>
  </div>
}
