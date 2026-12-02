import { useState, type ReactNode } from 'react'
import { Icon } from '../../shared/ui/ui'

const labels: Record<string, string> = { active: '활성', suspended: '정지', withdrawn: '탈퇴', review: '검토 중', disabled: '비활성', normal: '정상', delayed: '지연', failed: '실패', stopped: '중지', draft: '초안', registration: '참가 접수', running: '진행 중', completed: '완료', allowed: '허용', unknown: '미확인', disallowed: '금지', conditional: '조건부' }

export function Status({ value }: { value: string }) { return <span className={`admin-status status-${value}`}><i aria-hidden="true" />{labels[value] ?? value}</span> }
export function PageHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="admin-page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>
}
export function Toolbar({ query, onQuery, placeholder, status, onStatus, options, children }: { query: string; onQuery: (v: string) => void; placeholder: string; status?: string; onStatus?: (v: string) => void; options?: { value: string; label: string }[]; children?: ReactNode }) {
  return <div className="admin-toolbar"><label className="admin-search"><Icon name="search" /><span className="sr-only">{placeholder}</span><input type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={placeholder} /></label>{options && <label className="admin-filter"><span className="sr-only">상태 필터</span><select value={status} onChange={e => onStatus?.(e.target.value)}><option value="all">모든 상태</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}{children}</div>
}
export type Column<T> = { key: string; label: string; render: (item: T) => ReactNode }
export function AdminTable<T extends { id: string }>({ items, columns, label }: { items: T[]; columns: Column<T>[]; label: string }) {
  const [page, setPage] = useState(1)
  const last = Math.max(1, Math.ceil(items.length / 8)), current = Math.min(page, last)
  return <div className="admin-table-panel overflow-hidden rounded-xl"><div className="admin-table-scroll"><table className="admin-table"><caption className="sr-only">{label}</caption><thead><tr>{columns.map(c => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead><tbody>{items.slice((current - 1) * 8, current * 8).map(item => <tr key={item.id}>{columns.map(c => <td key={c.key}>{c.render(item)}</td>)}</tr>)}{items.length === 0 && <tr><td colSpan={columns.length}><div className="admin-empty"><Icon name="search" /><strong>검색 결과가 없습니다</strong><span>검색어나 상태 필터를 바꿔보세요.</span></div></td></tr>}</tbody></table></div><div className="admin-table-footer"><span>총 <strong>{items.length}</strong>개{items.length > 0 && ` 중 ${(current - 1) * 8 + 1}–${Math.min(current * 8, items.length)}개`}</span><div className="flex items-center gap-3"><button type="button" className="admin-page-button" aria-label="이전 페이지" disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button><span>{current} / {last}</span><button type="button" className="admin-page-button" aria-label="다음 페이지" disabled={current === last} onClick={() => setPage(current + 1)}>›</button></div></div></div>
}
export function FormActions({ onClose, label = '미리보기에 저장' }: { onClose: () => void; label?: string }) { return <div className="admin-form-actions"><button type="button" className="admin-button" onClick={onClose}>취소</button><button type="submit" className="admin-button primary">{label}</button></div> }
export function FormError({ children }: { children: ReactNode }) { return children ? <p className="admin-error" role="alert">{children}</p> : null }
