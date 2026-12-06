import { useState, type MouseEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CountryFlag } from './CountryFlag'
import { countries } from './calendar-demo'
import { CalendarMonthPicker } from './CalendarMonthPicker'
import { Icon } from '../../shared/ui/ui'
import { kstDay, releaseDay, releaseStatus, releaseTime, useCalendarApi, type Release } from './calendar-api'
import '../../shared/ui/feature-layout.css'

const dateKey = (date: Date) => date.toISOString().slice(0, 10)
const dateLabel = (date: Date) => `${date.getUTCMonth() + 1}.${String(date.getUTCDate()).padStart(2, '0')}`
const weekday = ['월', '화', '수', '목', '금', '토', '일']
function ReleaseCountry({ country }: { country: string }) {
  const code = country.toLowerCase()
  if (code === 'us' || code === 'kr' || code === 'eu' || code === 'jp' || code === 'cn' || code === 'gb') return <CountryFlag code={code} label />
  return <span>{country}</span>
}
function Source({ event, compact = false }: { event: Release; compact?: boolean }) {
  const safeUrl = /^https:\/\//.test(event.sourceUrl) ? event.sourceUrl : undefined
  const label = compact ? event.id.startsWith('bea-calendar:') ? 'BEA' : event.id.startsWith('fed-calendar:') ? 'Federal Reserve' : event.attribution : event.attribution
  return safeUrl ? <a title={event.attribution} href={safeUrl} target="_blank" rel="noopener noreferrer">{label} ↗</a> : <span>{label}</span>
}
function RequestState({ error, retry }: { error?: string; retry: () => void }) {
  if (!error) return null
  return <div className="feature-empty text-center [background:var(--ob-feature-panel)]" role="alert"><p>{error}</p><button className="feature-button whitespace-nowrap" onClick={retry}>다시 불러오기</button></div>
}
export function CalendarPage() {
  const [calendarOpen, setCalendarOpen] = useState(false)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = kstDay(new Date())
  const rawDate = params.get('date') || today
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T00:00:00Z`) : new Date(NaN)
  const day = Number.isFinite(parsed.getTime()) && dateKey(parsed) === rawDate ? parsed : new Date(`${today}T00:00:00Z`)
  const dayIndex = (day.getUTCDay() + 6) % 7
  const weekDay = (i: number) => new Date(day.getTime() + (i - dayIndex) * 86400000)
  const days = Array.from({ length: 7 }, (_, i) => weekDay(i))
  const monday = weekDay(0), sunday = weekDay(6)
  const selected = dateKey(day)
  // Fetch the week plus one day on either side so date-only source-zone events are not lost.
  const from = new Date(monday.getTime() - 86400000).toISOString()
  const to = new Date(sunday.getTime() + 2 * 86400000).toISOString()
  const query = new URLSearchParams({ from, to })
  const { data, error, retry } = useCalendarApi<{ items: Release[] }>(`/releases?${query}`)
  const countryParam = (params.get('country') ?? 'kr,us').toLowerCase()
  const allCountries = countryParam === 'all'
  const selectedCountries = countryParam.split(',').filter(code => countries.some(country => country.id === code))
  const dayEvents = (data?.items ?? []).filter(event => event.timePrecision === 'date'
    ? event.scheduledDate <= selected && event.scheduledEndDate >= selected
    : releaseDay(event) === selected)
  const matches = dayEvents.filter(event => allCountries || selectedCountries.includes(event.country.toLowerCase()))
  function selectCountries(codes: string[] | 'all') {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('country', codes === 'all' ? 'all' : codes.join(',') || 'none')
      return next
    }, { replace: true })
  }
  function openEvent(event: MouseEvent<HTMLTableRowElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!(event.target instanceof Element) || event.target.closest('a, button') || window.getSelection()?.toString()) return
    navigate(`/calendar/${encodeURIComponent(id)}`)
  }
  function selectDate(date: Date) {
    setParams(previous => { const next = new URLSearchParams(previous); next.set('date', dateKey(date)); return next }, { replace: true })
    setCalendarOpen(false)
  }
  return <div className="feature-page calendar-page w-full">
    <h1 className="sr-only">경제 캘린더</h1>
    <div className="calendar-date-controls items-center">
      <button className="feature-button whitespace-nowrap" onClick={() => selectDate(new Date(`${today}T00:00:00Z`))}>오늘</button>
      <button className="feature-button calendar-open-button whitespace-nowrap" aria-label="달력 열기" aria-haspopup="dialog" aria-expanded={calendarOpen} onClick={() => setCalendarOpen(true)}><Icon name="calendar-days" /></button>
      <div className="calendar-week-arrows"><button aria-label="이전 주" onClick={() => selectDate(new Date(day.getTime() - 7 * 86400000))}>‹</button><button aria-label="다음 주" onClick={() => selectDate(new Date(day.getTime() + 7 * 86400000))}>›</button></div>
      <h2>{monday.getUTCFullYear()}.{dateLabel(monday)} — {dateLabel(sunday)}</h2><span className="feature-muted ml-auto text-xs">시각 제공 일정은 한국 시간</span>
    </div>
    <div className="calendar-week grid-cols-7" role="group" aria-label="요일 선택">{days.map((d, i) => <button key={dateKey(d)} aria-pressed={dayIndex === i} onClick={() => selectDate(d)}><span>{weekday[i]} <strong>{d.getUTCDate()}</strong>{dateKey(d) === today && <em>오늘</em>}</span></button>)}</div>
    <div className="calendar-country-filters my-4 flex-wrap" role="group" aria-label="국가 필터">
      <button type="button" aria-pressed={allCountries} onClick={() => selectCountries('all')}>전체</button>
      {countries.map(country => <button type="button" key={country.id} aria-pressed={!allCountries && selectedCountries.includes(country.id)} onClick={() => selectCountries(allCountries ? [country.id] : selectedCountries.includes(country.id) ? selectedCountries.filter(code => code !== country.id) : [...selectedCountries, country.id])}><CountryFlag code={country.id} label /></button>)}
    </div>
    {calendarOpen && <CalendarMonthPicker selected={day} onSelect={selectDate} onClose={() => setCalendarOpen(false)} />}
    <div className="calendar-content"><section aria-label="일정 목록">
      <div className="calendar-day-label items-center"><h3>{day.getUTCMonth() + 1}월 {day.getUTCDate()}일 {weekday[dayIndex]}요일</h3>{data && <span>{matches.length}개 일정</span>}</div>
      {error || !data ? <RequestState error={error} retry={retry} /> : matches.length ?
        <table className="feature-table calendar-table calendar-live-table [font-variant-numeric:tabular-nums]"><thead><tr><th>시간</th><th>국가</th><th>발표 일정</th><th className="w-35 text-left">출처</th></tr></thead><tbody>{matches.map(event => <tr key={event.id} className="interactive-data-row" onClick={click => openEvent(click, event.id)}>
          <td><strong>{releaseTime(event)}</strong><small>{releaseStatus(event)}</small></td>
          <td><ReleaseCountry country={event.country} /></td>
          <td><Link className="calendar-event-link text-[13px]/[1.6] font-medium hover:underline hover:underline-offset-3" to={`/calendar/${encodeURIComponent(event.id)}`}>{event.title}</Link><small>{event.timePrecision === 'date' ? `${event.scheduledDate} ~ ${event.scheduledEndDate} · 현지 날짜` : event.referencePeriod}</small></td>
          <td className="w-35 text-left"><Source event={event} compact /></td>
        </tr>)}</tbody></table> : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h3>{dayEvents.length ? '선택한 국가의 일정이 없습니다' : '등록된 일정이 없습니다'}</h3>{dayEvents.length ? <button className="feature-button whitespace-nowrap" onClick={() => selectCountries('all')}>전체 국가 보기</button> : <p>다른 날짜를 선택해보세요.</p>}</div>}
      {matches.length > 0 && <p className="feature-footnote">{[...new Set(matches.map(event => event.attribution))].join(" · ")}</p>}
      <p className="feature-footnote">BEA·Federal Reserve 공식 일정입니다. 날짜만 제공되는 회의는 현지 날짜로 표시합니다. 발표 수치·예상치는 제공하지 않습니다.</p>
    </section></div>
  </div>
}
export function CalendarEventPage() {
  const { eventId } = useParams()
  const { data, error, retry } = useCalendarApi<Release | { status: 'unavailable' }>(`/releases/${encodeURIComponent(eventId ?? '')}`)
  return <div className="feature-page calendar-detail-page w-full">
    {error || !data ? <RequestState error={error} retry={retry} /> : !('id' in data) ? <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h1>현재 제공되지 않는 일정입니다</h1><Link to="/calendar">경제 캘린더</Link></div> :
      <article className="calendar-event-panel" aria-label="일정 상세">
        <header className="event-detail-header"><div className="event-detail-context items-center text-(--orne-text-61)"><ReleaseCountry country={data.country} /><span>{data.attribution}</span></div><h1>{data.title}</h1>
          <p className="event-detail-time flex items-center gap-3"><span className="event-detail-status">{releaseStatus(data)}</span><time>{releaseDay(data)}{data.timePrecision === 'date' && data.scheduledEndDate !== data.scheduledDate ? ` ~ ${data.scheduledEndDate}` : ''}</time><span>{releaseTime(data)}{data.scheduledAt ? ' KST' : ' · 현지 날짜'}</span></p>
        </header>
        <section className="event-detail-body flex flex-col gap-7 pt-7"><h2>일정 정보</h2><dl className="event-guide-facts">
          {data.referencePeriod && <div><dt>대상 기간</dt><dd>{data.referencePeriod}</dd></div>}
          <div><dt>원천 시간대</dt><dd>{data.sourceTimezone}</dd></div><div><dt>출처</dt><dd><Source event={data} /></dd></div>
          <div><dt>확인 시각</dt><dd>{new Date(data.retrievedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} KST</dd></div>
        </dl><p className="feature-footnote">일정은 제공처에 따라 변경될 수 있습니다. 발표 수치·예상치는 제공하지 않습니다.</p></section>
      </article>}
  </div>
}
