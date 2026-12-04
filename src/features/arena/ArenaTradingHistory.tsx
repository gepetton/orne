import { type ReactNode } from 'react'
import { arenaDate } from '../../lib/arena/api'
import '../../shared/trading/trading-activity.css'
import './arena-terminal-activity.css'

export function HistoryRecord({ name, summary, date, children }: { name: string; summary: ReactNode; date: string; children: ReactNode }) {
  return <li>
    <div className="arena-history-name min-w-0 text-[14px] wrap-anywhere"><strong>{name}</strong><small>{summary}</small><time dateTime={date}>{arenaDate(date)}</time></div>
    <div className="activity-record-value text-right wrap-anywhere">{children}</div>
  </li>
}
