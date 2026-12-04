import { useState } from 'react'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

const weekdays = ['월', '화', '수', '목', '금', '토', '일']
const key = (date: Date) => date.toISOString().slice(0, 10)

export function CalendarMonthPicker({ selected, onSelect, onClose }: {
  selected: Date
  onSelect: (date: Date) => void
  onClose: () => void
}) {
  const [month, setMonth] = useState(() => new Date(Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth(), 1)))
  const start = (month.getUTCDay() + 6) % 7
  const dates = Array.from({ length: 42 }, (_, index) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1 - start + index)))
  function move(amount: number) {
    setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + amount, 1)))
  }
  return <FeatureDialog title="날짜 선택" onClose={onClose}>
    <div className="calendar-month-picker">
      <div className="calendar-month-heading flex items-center justify-between"><button aria-label="이전 달" onClick={() => move(-1)}>‹</button><strong aria-live="polite">{month.getUTCFullYear()}년 {month.getUTCMonth() + 1}월</strong><button aria-label="다음 달" onClick={() => move(1)}>›</button></div>
      <div className="calendar-month-grid grid-cols-7">
        {weekdays.map(day => <span className="calendar-weekday text-center" key={day}>{day}</span>)}
        {dates.map(date => {
          return <button key={key(date)} className={date.getUTCMonth() !== month.getUTCMonth() ? 'outside-month' : undefined}
            aria-label={`${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`}
            aria-pressed={key(date) === key(selected)} onClick={() => onSelect(date)}>
            {date.getUTCDate()}
          </button>
        })}
      </div>
    </div>
  </FeatureDialog>
}
