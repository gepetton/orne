import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exampleMemberId } from '../chat/chat-example'
import type { Group } from './groups-example'

const periods = { week: '이번 주', month: '이번 달' } as const
type Period = keyof typeof periods

function Rate({ value }: { value: string }) {
  const down = value.startsWith('-')
  return <span className={`numerals flex-none font-semibold ${down ? 'market-down' : 'market-up'}`}>{down ? '' : '+'}{value}%</span>
}

/** The low table over the conversation. Folded it is one line with the reader's own place. */
export function GroupRanking({ group }: { group: Group }) {
  const [period, setPeriod] = useState<Period>('week'), [folded, setFolded] = useState(false)
  const joined = group.members.flatMap(member => member.returns ? [{ ...member, rate: member.returns[period] }] : []).toSorted((a, b) => Number(b.rate) - Number(a.rate))
  const away = group.members.filter(member => !member.returns)
  const place = joined.findIndex(member => member.id === exampleMemberId), mine = joined[place]
  return <section aria-label="그룹 순위" className="flex-none border-b border-(--board-line) px-2 pb-1.5">
    <div className="flex h-9 items-center">
      {folded && mine ? <p className="flex min-w-0 flex-1 gap-2 px-2 text-[13px]"><span className="text-muted">{periods[period]}</span><strong className="font-semibold">{place + 1}위</strong><Rate value={mine.rate} /></p>
        : <><div className="flex" role="group" aria-label="순위 기간">{(Object.keys(periods) as Period[]).map(key =>
          <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)} className="h-7 cursor-pointer rounded-[7px] px-2 text-[13px] text-muted hover:bg-(--board-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--board-steel) aria-pressed:font-[650] aria-pressed:text-foreground">{periods[key]}</button>)}</div>
          <Link to="/arena/trade" className="ml-auto rounded-[7px] px-1.5 py-1 text-[12px] whitespace-nowrap text-muted hover:bg-(--board-hover) hover:text-foreground">Arena에서 거래하기</Link></>}
      <button type="button" aria-label={folded ? '순위 펴기' : '순위 접기'} aria-expanded={!folded} onClick={() => setFolded(!folded)} className="grid size-7 flex-none cursor-pointer place-items-center rounded-[7px] text-muted hover:bg-(--board-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--board-steel)">
        <svg className={folded ? undefined : 'rotate-180'} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </div>
    {/* Five lines, three in a low window; the others scroll in their place. */}
    {!folded && <ol tabIndex={0} aria-label={`${periods[period]} 순위`} className="max-h-[140px] [scrollbar-width:none] overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--board-steel) [@media(max-height:760px)]:max-h-[84px]">
      {[...joined, ...away].map((member, index) => {
        const me = member.id === exampleMemberId
        return <li key={member.id} aria-current={me || undefined} className="flex h-7 items-center gap-2 rounded-[7px] px-2 text-[13px] aria-current:bg-(--orne-accent-18)/45 aria-current:font-semibold dark:aria-current:bg-(--orne-accent-18)/16">
          <span className="numerals w-4 flex-none text-center text-muted">{index < joined.length ? index + 1 : ''}</span>
          <span className={`min-w-0 truncate ${member.returns ? '' : 'text-muted'}`}><bdi>{member.name}</bdi></span>
          {member.bot && <span className="flex-none rounded-[4px] border border-(--board-line) px-1 text-[10px] leading-4 text-muted">AI</span>}
          <span className="ml-auto flex-none">{member.returns ? <Rate value={member.returns[period]} /> : <span className="text-[12px] text-muted">참가 전</span>}</span>
        </li>
      })}
    </ol>}
  </section>
}
