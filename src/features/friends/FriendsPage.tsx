/* eslint-disable react/set-state-in-effect -- Reset loading and stale results when the external API request changes. */
import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../shared/ui/ui'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useMemberProfile } from '../../lib/account/profile-context'
import { memberError } from '../../lib/account/api'
import { friendAction, friendPage, type FriendAction, type FriendPage, type FriendPerson } from './friends-api'
import { useFriends } from './friends-context'
import '../../shared/ui/feature-layout.css'
import './friends-page.css'
const tabs = [{ id: 'list', label: '내 친구' }, { id: 'find', label: '친구 찾기' }, { id: 'requests', label: '요청' }]
export function FriendsPage({ signedIn }: { signedIn: boolean }) {
  const [params] = useSearchParams()
  const { incomingCount } = useFriends()
  const selected = params.get('view')
  const view = selected === 'find' || selected === 'requests' || selected === 'blocked' ? selected : 'list'
  if (!signedIn) return <Navigate to="/login" replace state={{ returnTo: `/friends${params.size ? `?${params}` : ''}` }} />
  return <div className="feature-page friends-page w-full">
    <header className="feature-heading gap-5"><h1>친구</h1><Link className="friends-manage-link" to="?view=blocked" aria-current={view === 'blocked' ? 'page' : undefined}>차단 관리</Link></header>
    <div className="friends-layout grid-cols-[minmax(200px,250px)_minmax(0,1fr)] items-start">
      <div className="friends-sidebar min-w-0">
        <MyNickname />
        <nav className="friends-tabs grid gap-1 [@media(max-width:767px)]:flex [@media(max-width:767px)]:gap-5" aria-label="친구 메뉴">{tabs.map(tab => <Link key={tab.id} to={`?view=${tab.id}`} aria-current={view === tab.id ? 'page' : undefined}>{tab.label}{tab.id === 'requests' && incomingCount > 0 && <span className="friends-count bg-foreground">{incomingCount}</span>}</Link>)}</nav>
      </div>
      <FriendsContent key={`${view}:${params.get('q') || ''}`} view={view} initialQuery={params.get('q') || ''} />
    </div>
  </div>
}
function MyNickname() {
  const profile = useMemberProfile()
  const nickname = profile.profile?.nickname
  const [copy, setCopy] = useState<'idle' | 'done' | 'manual'>('idle')
  useEffect(() => {
    if (copy === 'idle') return
    const timer = window.setTimeout(() => setCopy('idle'), 4000)
    return () => window.clearTimeout(timer)
  }, [copy])
  async function copyNickname() {
    if (!nickname) return
    try {
      await navigator.clipboard.writeText(nickname)
      setCopy('done')
    } catch {
      setCopy('manual')
    }
  }
  return <section className="friends-identity grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 bg-surface-subtle" aria-label="내 닉네임">
    <span className="friends-avatar flex size-10 items-center justify-center" aria-hidden="true">{Array.from(nickname || '나')[0]}</span>
    <div className="friends-identity-name"><span>내 닉네임</span><strong>{nickname || (profile.loading ? '' : '확인할 수 없어요')}</strong></div>
    {nickname ? <button className="friends-copy" aria-label="내 닉네임 복사" onClick={() => void copyNickname()}>{copy === 'done' ? '복사됨' : '복사'}</button>
      : !profile.loading && <button className="friends-copy" onClick={profile.reload}>다시 확인</button>}
    <span role="status" className={copy === 'manual' ? 'friends-manual-copy col-span-full' : 'sr-only'}>{copy === 'manual' ? '닉네임을 선택해 직접 복사해 주세요.' : copy === 'done' ? '닉네임을 복사했어요.' : ''}</span>
  </section>
}
function FriendsContent({ view, initialQuery }: { view: string; initialQuery: string }) {
  const friends = useFriends()
  const [query, setQuery] = useState(initialQuery)
  const [submitted, setSubmitted] = useState(initialQuery.trim())
  const [direction, setDirection] = useState<'incoming' | 'outgoing'>('incoming')
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const [result, setResult] = useState<FriendPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [menu, setMenu] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<{ person: FriendPerson; action: 'remove' | 'block' } | null>(null)
  const cursor = cursors.at(-1) ?? null
  useEffect(() => {
    const controller = new AbortController()
    setResult(null); setError(''); setMenu(null)
    if (view === 'find' && submitted.length < 2) { setLoading(false); return () => controller.abort() }
    setLoading(true)
    void friendPage(view, direction, submitted, cursor, controller.signal).then(value => { if (!controller.signal.aborted) setResult(value) })
      .catch(e => { if (!controller.signal.aborted) setError(memberError(e)) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [view, direction, submitted, cursor, friends.revision, retry])
  async function perform(person: FriendPerson, action: FriendAction) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await friendAction(person, action)
      const text: Record<FriendAction, string> = { request: '친구 요청을 보냈어요.', accept: '친구가 되었어요.', decline: '요청을 거절했어요.', cancel: '요청을 취소했어요.', remove: '친구를 삭제했어요.', block: '차단했어요. 친구 관계와 대기 요청이 해제됐어요.', unblock: '차단을 해제했어요. 친구 관계는 복원되지 않아요.' }
      setNotice(text[action])
      setConfirmation(null); setMenu(null); setCursors([null]); await friends.refresh()
    } catch (e) { setError(memberError(e)) }
    finally { setBusy(false) }
  }
  const title = view === 'list' ? `내 친구${friends.summary ? ` ${friends.summary.friends}명` : ''}` : view === 'find' ? '친구 찾기' : view === 'blocked' ? '차단한 사용자' : '친구 요청'
  const search = (view === 'find' ? submitted : query).trim().normalize('NFC').toLowerCase()
  const matches = (result?.items || []).filter(person => !search || person.nickname?.normalize('NFC').toLowerCase().includes(search))
  const exact = view === 'find' ? matches.find(person => person.nickname?.normalize('NFC').toLowerCase() === search) : undefined
  const rows = exact ? [exact, ...matches.filter(person => person.memberId !== exact.memberId)] : matches
  const emptyText = view === 'find' ? (submitted ? '일치하는 닉네임이 없어요' : '찾고 싶은 친구의 닉네임을 입력하세요')
    : query.trim() ? '이 페이지에 일치하는 친구가 없어요'
    : view === 'list' ? '아직 추가한 친구가 없어요'
    : view === 'blocked' ? '차단한 사용자가 없어요'
    : direction === 'incoming' ? '받은 요청이 없어요' : '보낸 요청이 없어요'
  return <section className="friends-content min-w-0" aria-label={title} aria-busy={loading || busy}>
    <div className="friends-section-heading"><h2>{title}</h2></div>
    {view === 'requests' && <div className="friends-request-tabs bg-surface-subtle" role="group" aria-label="요청 종류">{(['incoming', 'outgoing'] as const).map(value => <button key={value} disabled={busy} aria-pressed={direction === value} onClick={() => { setDirection(value); setCursors([null]); setQuery('') }}>{value === 'incoming' ? '받은 요청' : '보낸 요청'} {friends.summary?.[value] ?? ''}</button>)}</div>}
    {view !== 'blocked' && <form className="friends-search flex gap-2" role="search" onSubmit={event => { event.preventDefault(); const value = query.trim(); if (view === 'find' && value.length < 2) { setError('닉네임은 두 글자 이상 입력하세요.'); return } setSubmitted(value); setCursors([null]); setRetry(v => v + 1); setNotice('') }}>
      <label className="friends-search-field flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg bg-surface-subtle text-muted"><Icon name="search" className="size-4 shrink-0" /><span className="sr-only">{view === 'find' ? '닉네임 검색' : '현재 페이지에서 닉네임 검색'}</span><input className="w-full min-w-0 bg-transparent outline-none" value={query} maxLength={40} placeholder={view === 'find' ? '닉네임 검색' : '현재 페이지에서 검색'} onChange={e => setQuery(e.target.value)} /></label>
      {view === 'find' && <button className="feature-button primary whitespace-nowrap" disabled={busy || loading}>검색</button>}
    </form>}
    {(error || friends.error) && <p className="friends-error" role="alert">{error || friends.error} <button type="button" onClick={() => { setRetry(v => v + 1); void friends.refresh() }}>다시 시도</button></p>}
    <div className="friends-feedback" role="status">{loading ? null : notice}</div>
    <ul className="friends-list list-none">{rows.map(person => <li key={person.memberId} className="friends-person grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 [@media(max-width:767px)]:gap-2">
      <span className="friends-avatar flex size-10 items-center justify-center" aria-hidden="true">{Array.from(person.nickname || '?')[0]}</span>
      <div className="friends-person-name"><strong>{person.nickname || '닉네임 확인 불가'}</strong>{person.relationship === 'friend' && view === 'find' && <small>내 친구</small>}{person.relationship === 'outgoing' && <small>수락 대기</small>}</div>
      <div className="friends-row-actions items-center">
        {person.relationship === 'none' && <button disabled={busy} className="feature-button primary whitespace-nowrap" onClick={() => { void perform(person, 'request') }}>친구 요청</button>}
        {person.relationship === 'incoming' && <><button disabled={busy} className="feature-button primary whitespace-nowrap" onClick={() => { void perform(person, 'accept') }}>수락</button><button disabled={busy} className="friends-text-action" onClick={() => { void perform(person, 'decline') }}>거절</button></>}
        {person.relationship === 'outgoing' && <button disabled={busy} className="feature-button whitespace-nowrap" onClick={() => { void perform(person, 'cancel') }}>요청 취소</button>}
        {person.relationship === 'blocked' ? <button disabled={busy} className="feature-button whitespace-nowrap" onClick={() => { void perform(person, 'unblock') }}>차단 해제</button> : <div className="friends-more relative" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null) }} onKeyDown={e => { if (e.key === 'Escape') { setMenu(null); e.currentTarget.querySelector<HTMLButtonElement>('.friends-more-trigger')?.focus() } }}>
          <button disabled={busy} className="friends-more-trigger" aria-label={`${person.nickname || '사용자'} 관리`} aria-expanded={menu === person.memberId} onClick={() => setMenu(menu === person.memberId ? null : person.memberId)}>⋯</button>
          {menu === person.memberId && <div className="friends-more-options absolute top-full right-0 z-10 w-32 bg-surface">{person.relationship === 'friend' && <button onClick={() => setConfirmation({ person, action: 'remove' })}>친구 삭제</button>}<button onClick={() => setConfirmation({ person, action: 'block' })}>차단</button></div>}
        </div>}
      </div>
    </li>)}</ul>
    {!loading && !error && !friends.error && rows.length === 0 && <div className="friends-empty text-center text-muted">
      <Icon name={view === 'find' ? 'search' : 'users'} />
      <h3>{emptyText}</h3>
      {view === 'list' && !query.trim() && <Link className="feature-button whitespace-nowrap" to="?view=find">친구 찾기</Link>}
    </div>}
    {(cursors.length > 1 || result?.nextCursor) && <nav className="friends-pagination flex items-center justify-center gap-4 text-[13px]" aria-label="친구 목록 페이지"><button disabled={loading || busy || cursors.length === 1} onClick={() => setCursors(value => value.slice(0, -1))}>이전</button><span>{cursors.length}페이지</span><button disabled={loading || busy || !result?.nextCursor} onClick={() => { if (result?.nextCursor) setCursors(value => [...value, result.nextCursor]) }}>다음</button></nav>}
    {confirmation && <FeatureDialog variant="confirmation" dismissible={!busy} title={confirmation.action === 'block' ? '사용자 차단' : '친구 삭제'} onClose={() => { if (!busy) setConfirmation(null) }}><div className="feature-dialog-content friends-confirm"><p>{confirmation.person.nickname}님을 {confirmation.action === 'block' ? '차단' : '친구에서 삭제'}할까요?</p><p>친구 관계를 복원하려면 다시 요청하고 수락해야 해요.</p>{error && <p role="alert">{error}</p>}<div><button disabled={busy} className="feature-button whitespace-nowrap" onClick={() => setConfirmation(null)}>취소</button><button disabled={busy} className="feature-button primary whitespace-nowrap" onClick={() => { void perform(confirmation.person, confirmation.action) }}>{busy ? '처리 중…' : '확인'}</button></div></div></FeatureDialog>}
  </section>
}
