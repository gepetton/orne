import { useId, useState } from 'react'
import Decimal from 'decimal.js'
import { currencyLabel, unitPriceLabel } from '../../lib/currency'
import { createPortal } from 'react-dom'
import { ArenaExitPanel } from './ArenaExitPanel'
import { useToastWhen } from '../../shared/ui/Toast'
import './arena-exit-orders.css'

export type EntryConditions = { mode: 'percent' | 'price'; stop: string; take: string }
export const emptyConditions: EntryConditions = { mode: 'percent', stop: '', take: '' }

export function ArenaEntryConditions({ value, onChange, short, currency, priceTick, instrumentId }: {
  value: EntryConditions; onChange: (value: EntryConditions) => void; short: boolean; currency: string; priceTick?: string | null; instrumentId?: string
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const [draft, setDraft] = useState(value)
  const id = useId()
  const percent = draft.mode === 'percent'
  const validNumbers = ([['stop', !short], ['take', short]] as const).every(([key, downward]) => {
    const v = draft[key]
    if (!v) return true
    const pattern = percent ? /^\d{1,8}(\.\d{1,4})?$/ : /^\d{1,30}(\.\d{1,18})?$/
    return pattern.test(v) && new Decimal(v).gt(0) && (!percent || !downward || new Decimal(v).lt(100))
  })
  const ordered = !validNumbers || percent || !draft.stop || !draft.take ||
    (short ? new Decimal(draft.stop).gt(draft.take) : new Decimal(draft.stop).lt(draft.take))
  useToastWhen(!!anchor && !validNumbers && (percent ? '양수를 입력하세요. 하락률은 100% 미만입니다.' : '0보다 큰 가격을 입력하세요.'))
  useToastWhen(!!anchor && !ordered && (short ? '손절가는 익절가보다 높아야 합니다.' : '익절가는 손절가보다 높아야 합니다.'))
  const display = (raw: string) => value.mode === 'percent' ? `${raw}%` : unitPriceLabel(raw, currency, priceTick, instrumentId)
  return <>
    <div className="entry-condition-control min-h-11">
      <button type="button" className="arena-exit-trigger gap-1" aria-haspopup="dialog" aria-expanded={!!anchor}
        aria-controls={anchor ? id : undefined} aria-describedby={value.stop || value.take ? id + '-summary' : undefined}
        onClick={e => { if (!anchor) { setDraft(value); setAnchor(e.currentTarget) } }}>
        조건 주문
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {(value.stop || value.take) && <span className="entry-condition-summary" id={id + '-summary'}>
        {value.stop && <span>손절 <strong title={value.stop}>{display(value.stop)}</strong></span>}
        {value.take && <span>익절 <strong title={value.take}>{display(value.take)}</strong></span>}
      </span>}
    </div>
    {anchor && createPortal(<ArenaExitPanel id={id} anchor={anchor} title="조건 주문" compact busy={false} onClose={() => setAnchor(null)}>
      <div className="entry-condition-fields">
        <div className="exit-mode [background:var(--ob-feature-well)]" role="group" aria-label="조건 입력 방식">
          {(['percent', 'price'] as const).map(mode => <button key={mode} type="button" aria-pressed={draft.mode === mode}
            onClick={() => { if (draft.mode !== mode) setDraft({ ...emptyConditions, mode }) }}>
            {mode === 'percent' ? '비율' : '가격'}
          </button>)}
        </div>
        {(['stop', 'take'] as const).map(key => <label key={key} className="exit-field">
          <span>{key === 'stop' ? '손절' : '익절'}</span>
          <input inputMode="decimal" placeholder="입력" value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
          <small>{percent ? ((key === 'stop') !== short ? '% 하락' : '% 상승') : currencyLabel(currency)}</small>
        </label>)}
        <div className="entry-condition-actions">
          {(value.stop || value.take) && <button type="button" className="feature-text-link" onClick={() => { onChange(emptyConditions); setAnchor(null) }}>조건 해제</button>}
          <button type="button" className="feature-button whitespace-nowrap" onClick={() => setAnchor(null)}>취소</button>
          <button type="button" className="feature-button primary whitespace-nowrap" disabled={!validNumbers || !ordered} onClick={() => { onChange(draft); setAnchor(null) }}>적용</button>
        </div>
      </div>
    </ArenaExitPanel>, document.body)}
  </>
}
