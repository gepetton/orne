import { useState, type ReactNode } from 'react'
import { adminError, type AdminPage, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
const tones: Record<string, string> = { active: 'ok', normal: 'ok', allowed: 'ok', succeeded: 'ok', connected: 'ok', delayed: 'warn', degraded: 'warn', conditional: 'warn', pending: 'warn', review: 'warn', failed: 'bad', suspended: 'bad', disallowed: 'bad', cancelled: 'bad', stopped: 'bad', policy_blocked: 'bad', receiving: 'ok', gap: 'warn', connecting: 'warn', awaiting_first_tick: 'warn', running: 'live', registration: 'live' }
// Colors the existing state text by meaning; the visible label stays exactly what the caller passes.
export function StateBadge({ value, label }: { value: string; label?: string }) {
  return <span className={`admin-status tone-${tones[value] ?? 'neutral'}`}><i aria-hidden="true" />{label ?? value}</span>
}
type DataColumn<T> = { label: string; numeric?: boolean; render: (item: T) => ReactNode }

export function ReadState({ read }: { read: { loading: boolean; error?: unknown; retry: () => void } }) {
  if (read.loading) return null
  if (read.error) return <div className="admin-read-state admin-error min-h-10" role="alert"><span>{adminError(read.error)}</span><button className="admin-button justify-center whitespace-nowrap" onClick={read.retry}>다시 불러오기</button></div>
  return null
}

export function DataTable<T>({ items, columns, label, rowKey }: { items: T[]; columns: DataColumn<T>[]; label: string; rowKey: (item: T) => string }) {
  return <div className="admin-table-scroll overflow-x-auto"><table className="admin-table w-full text-left text-xs">
    <caption className="sr-only">{label}</caption>
    <thead><tr>{columns.map(c => <th key={c.label} className={c.numeric ? 'admin-cell-number' : undefined} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>
      {items.map(item => <tr key={rowKey(item)}>{columns.map(c => <td key={c.label} className={c.numeric ? 'admin-cell-number' : undefined}>{c.render(item)}</td>)}</tr>)}
      {!items.length && <tr><td colSpan={columns.length} className="admin-table-empty">등록된 항목이 없습니다.</td></tr>}
    </tbody>
  </table></div>
}

export function PagedTable<T>({ path, cursorParam = 'after', columns, rowKey, label }: { path: string; cursorParam?: string; columns: DataColumn<T>[]; rowKey: (item: T) => string; label: string }) {
  const { revision } = useAdminCommands()
  const [cursors, setCursors] = useState<(string | number)[]>([])
  const cursor = cursors.at(-1)
  const read = useAdminRead<AdminPage<T> & { next?: string | null }>(`${path}${path.includes('?') ? '&' : '?'}limit=20${cursor === undefined ? '' : `&${cursorParam}=${encodeURIComponent(cursor)}`}`, revision)
  // The chat reports call it `next`.
  const nextCursor = read.data?.nextCursor ?? read.data?.next ?? null
  return <div><ReadState read={read} />{read.data && <>
    <DataTable items={read.data.items} columns={columns} label={label} rowKey={rowKey} />
    <div className="admin-table-footer justify-between text-(--ad-muted)">
      <span>{cursors.length + 1}페이지 ({read.data.items.length}개)</span>
      <div className="admin-table-controls flex flex-wrap items-center gap-2">
        <button className="admin-text-button whitespace-nowrap" onClick={read.retry}>새로고침</button>
        <button className="admin-button justify-center whitespace-nowrap" disabled={!cursors.length} onClick={() => setCursors(v => v.slice(0, -1))}>이전 페이지</button>
        <button className="admin-button justify-center whitespace-nowrap" disabled={nextCursor === null} onClick={() => { if (nextCursor !== null) setCursors(v => [...v, nextCursor]) }}>다음 페이지</button>
      </div>
    </div>
  </>}</div>
}
