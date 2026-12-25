import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adminAmount, adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { chatAbsent, chatFieldLabels, chatMessageLabels, chatResultLabels, chatRoomName, type ChatBot, type ChatCase, type ChatRestriction, type ChatRoom, type ChatState } from '../../lib/admin/chat'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { reportReasons } from '../chat/chat-types'
import { FormActions, PageHeading } from './AdminUI'
import { DataTable, PagedTable, ReadState, StateBadge } from './AdminLiveUI'

// Each command sets a state, so the server takes no version; the command id makes a repeat safe.
function useChatCommand() {
  const { propose, locked } = useAdminCommands()
  return { locked, send: (command: string, title: string, target: string, data: Record<string, unknown>, extra: { warning?: string; before?: Record<string, unknown> } = {}) =>
    propose({ title, target, path: `/admin/chat/${command}/commands`, body: { data }, labels: chatFieldLabels, ...extra }) }
}
function Action({ label, danger, disabled, onClick }: { label: string; danger?: boolean; disabled: boolean; onClick: () => void }) {
  return <button type="button" className={`admin-text-button whitespace-nowrap${danger ? ' danger' : ''}`} disabled={disabled} onClick={onClick}>{label}</button>
}

const lengths = [[1, '1일'], [3, '3일'], [7, '7일'], [30, '30일'], [365, '1년']] as const
type Author = { authorId: string; name: string }
function RestrictDialog({ author, onClose }: { author: Author; onClose: () => void }) {
  const { send } = useChatCommand()
  const [days, setDays] = useState('1')
  return <FeatureDialog title="채팅 정지" onClose={onClose}><form className="admin-dialog-body admin-form" onSubmit={e => {
    e.preventDefault()
    send('restrict-author', '채팅 정지', author.name, { authorId: author.authorId, until: new Date(Date.now() + Number(days) * 86_400_000).toISOString() })
    onClose()
  }}>
    <p><strong>{author.name}</strong></p>
    <label>정지 기간<select value={days} onChange={e => setDays(e.target.value)}>{lengths.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <p className="admin-note">채팅 쓰기만 막습니다. 읽기와 거래는 그대로입니다. 이미 정지된 회원은 새 기간으로 바뀝니다.</p>
    <FormActions onClose={onClose} label="변경 내용 확인" />
  </form></FeatureDialog>
}

function CaseActions({ item, onRestrict }: { item: ChatCase; onRestrict: (author: Author) => void }) {
  const { send, locked } = useChatCommand()
  const { messageId, messageStatus, authorId } = item
  const name = item.nickname ?? '알 수 없는 회원'
  const target = item.writtenAt ? `${name}, ${adminTime(item.writtenAt)}에 쓴 글` : name
  return <div className="flex flex-wrap gap-3">
    {messageId && messageStatus === 'held' && <Action label="다시 보이기" disabled={locked} onClick={() => send('restore-message', '글 다시 보이기', target, { messageId }, { warning: '이후에는 신고만으로 다시 가려지지 않습니다.' })} />}
    {messageId && messageStatus === 'visible' && <Action label="가리기" disabled={locked} onClick={() => send('hold-message', '글 가리기', target, { messageId })} />}
    {messageId && (messageStatus === 'held' || messageStatus === 'visible') && <Action label="글 삭제" danger disabled={locked} onClick={() => send('delete-message', '글 삭제', target, { messageId }, { warning: '채팅에서 글이 지워지고 되돌릴 수 없습니다.' })} />}
    {authorId && <Action label="채팅 정지" danger disabled={locked} onClick={() => onRestrict({ authorId, name })} />}
    {authorId && item.restrictedUntil && <Action label="정지 해제" disabled={locked} onClick={() => send('lift-author', '채팅 정지 해제', name, { authorId })} />}
    {/* The server closes a hidden message only by showing or deleting it. */}
    {item.status === 'open' && messageStatus !== 'held' && <>
      <Action label="문제 없음" disabled={locked} onClick={() => send('close-case', '신고 처리: 문제 없음', target, { caseId: item.id, restricted: false })} />
      {item.restrictedUntil && <Action label="정지로 처리" disabled={locked} onClick={() => send('close-case', '신고 처리: 채팅 정지', target, { caseId: item.id, restricted: true })} />}
    </>}
  </div>
}

function Cases({ onRestrict }: { onRestrict: (author: Author) => void }) {
  const [status, setStatus] = useState<'open' | 'closed'>('open')
  return <section className="admin-live-section">
    <h2>신고</h2>
    <p className="admin-helper">서로 다른 회원 3명이 신고하면 글이 가려집니다. 처리 사유에는 글 내용이나 개인정보를 옮겨 적지 마세요.</p>
    <div className="admin-tabs" role="group" aria-label="신고 상태">{([['open', '처리할 신고'], ['closed', '처리한 신고']] as const).map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}</div>
    <PagedTable<ChatCase> key={status} path={`/chat/cases?status=${status}`} rowKey={r => r.id} label={status === 'open' ? '처리할 신고 목록' : '처리한 신고 목록'} columns={[
      { label: '신고 대상', render: r => <div className="max-w-sm min-w-48">
        {r.kind === 'message' ? <p className="wrap-anywhere whitespace-pre-wrap">{r.text}</p> : <p>회원 신고</p>}
        <small className="block text-[11px] text-(--ad-muted)">{r.nickname ?? '알 수 없는 회원'}{r.writtenAt && `, ${adminTime(r.writtenAt)}`}</small>
      </div> },
      { label: '사유', render: r => r.reasons.map(reason => (reportReasons as Record<string, string>)[reason] ?? reason).join(', ') || '—' },
      { label: '신고', numeric: true, render: r => <span>{adminAmount(r.reports)}<small>인정 {adminAmount(r.countedReports)}</small></span> },
      status === 'open' ? { label: '신고 시각 (KST)', render: r => adminTime(r.openedAt) } : { label: '처리 시각 (KST)', render: r => <span>{adminTime(r.closedAt)}<small>{chatResultLabels[r.result ?? ''] ?? r.result}</small></span> },
      { label: '상태', render: r => <span>{r.kind === 'message' ? chatMessageLabels[r.messageStatus ?? ''] ?? '보관 기간 지남' : '—'}{r.restrictedUntil && <small>{adminTime(r.restrictedUntil)}까지 정지</small>}</span> },
      { label: '관리', render: r => <CaseActions item={r} onRestrict={onRestrict} /> },
    ]} />
  </section>
}

function SlowDialog({ room, onClose }: { room: ChatRoom; onClose: () => void }) {
  const { send } = useChatCommand()
  const [seconds, setSeconds] = useState(String(room.slowSeconds))
  return <FeatureDialog title="느리게 쓰기" onClose={onClose}><form className="admin-dialog-body admin-form" onSubmit={e => {
    e.preventDefault()
    send('set-room', '느리게 쓰기 변경', chatRoomName(room.id), { room: room.id, locked: room.locked, slowSeconds: Number(seconds) }, { before: { ...room } })
    onClose()
  }}>
    <label>회원 한 명의 글 간격 (초)<input type="number" required min={0} max={3600} step={1} value={seconds} onChange={e => setSeconds(e.target.value)} /></label>
    <p className="admin-note">0이면 느리게 쓰기를 끕니다. 최대 3600초입니다.</p>
    <FormActions onClose={onClose} label="변경 내용 확인" />
  </form></FeatureDialog>
}

function BotDialog({ bot, onClose }: { bot: ChatBot | null; onClose: () => void }) {
  const { send } = useChatCommand()
  const [id, setId] = useState(bot?.id ?? ''), [name, setName] = useState(bot?.name ?? ''), [interval, setInterval] = useState(String(bot?.minIntervalSeconds ?? 60))
  return <FeatureDialog title={bot ? '채팅 봇 수정' : '채팅 봇 등록'} onClose={onClose}><form className="admin-dialog-body admin-form" onSubmit={e => {
    e.preventDefault()
    send('save-bot', bot ? '채팅 봇 수정' : '채팅 봇 등록', name.trim(), { id, name: name.trim(), enabled: bot?.enabled ?? false, minIntervalSeconds: Number(interval) }, bot ? { before: { ...bot } } : {})
    onClose()
  }}>
    {!bot && <label>봇 ID<input required maxLength={40} pattern="[a-z0-9\-]+" title="영문 소문자, 숫자, 붙임표" value={id} onChange={e => setId(e.target.value)} /></label>}
    <label>봇 이름<input required maxLength={20} pattern=".*\S.*" value={name} onChange={e => setName(e.target.value)} /></label>
    <label>최소 간격 (초)<input type="number" required min={0} max={86400} step={1} value={interval} onChange={e => setInterval(e.target.value)} /></label>
    {!bot && <p className="admin-note">꺼진 채로 등록됩니다. 서버에 그 ID로 글을 쓰는 기능이 있어야 동작합니다.</p>}
    <FormActions onClose={onClose} label="변경 내용 확인" />
  </form></FeatureDialog>
}

function Terms({ terms }: { terms: string[] }) {
  const { send, locked } = useChatCommand()
  const [term, setTerm] = useState('')
  return <section className="admin-live-section">
    <h2>금지어</h2>
    <p className="admin-helper">띄어쓰기와 기호를 빼고 비교합니다. 짧은 말은 엉뚱한 글도 막을 수 있습니다.</p>
    <form className="admin-toolbar admin-form" onSubmit={e => { e.preventDefault(); send('set-term', '금지어 추가', term.trim(), { term: term.trim(), banned: true }) }}>
      <label>새 금지어<input required minLength={2} maxLength={60} value={term} onChange={e => setTerm(e.target.value)} /></label>
      <button type="submit" className="admin-button justify-center whitespace-nowrap" disabled={locked || term.trim().length < 2}>금지어 추가</button>
    </form>
    <DataTable items={terms} rowKey={r => r} label="금지어 목록" columns={[
      { label: '금지어', render: r => r },
      { label: '관리', render: r => <Action label="삭제" danger disabled={locked} onClick={() => send('set-term', '금지어 삭제', r, { term: r, banned: false })} /> },
    ]} />
  </section>
}

export function AdminLiveChat() {
  const { revision } = useAdminCommands()
  const { send, locked } = useChatCommand()
  const read = useAdminRead<ChatState>('/chat', revision)
  const [restrict, setRestrict] = useState<Author | null>(null), [slow, setSlow] = useState<ChatRoom | null>(null)
  const [bot, setBot] = useState<{ item: ChatBot | null } | null>(null)
  const state = read.data
  if (chatAbsent(read.error)) return <><PageHeading title="채팅" /><p className="admin-helper">이 서버에는 아직 채팅 관리가 없습니다.</p></>
  return <><PageHeading title="채팅" description="채팅을 여닫는 스위치는 운영 현황에 있습니다. 채팅이 닫혀 있어도 여기서 관리할 수 있습니다." />
    <Cases onRestrict={setRestrict} />
    <ReadState read={read} />
    {state && <>
      <section className="admin-live-section">
        <h2>채팅방</h2>
        <DataTable<ChatRoom> items={state.rooms} rowKey={r => r.id} label="채팅방 목록" columns={[
          { label: '방', render: r => chatRoomName(r.id) },
          { label: '상태', render: r => <StateBadge value={r.locked ? 'stopped' : 'active'} label={r.locked ? '잠김' : '열림'} /> },
          { label: '느리게 쓰기', render: r => r.slowSeconds > 0 ? `${adminAmount(r.slowSeconds)}초에 한 번` : '꺼짐' },
          { label: '관리', render: r => <div className="flex flex-wrap gap-3">
            <Action label={r.locked ? '잠금 해제' : '방 잠그기'} danger={!r.locked} disabled={locked} onClick={() => send('set-room', r.locked ? '방 잠금 해제' : '방 잠그기', chatRoomName(r.id), { room: r.id, locked: !r.locked, slowSeconds: r.slowSeconds }, { before: { ...r }, warning: r.locked ? undefined : '회원이 새 글을 쓸 수 없습니다. 읽기와 봇의 글은 계속됩니다.' })} />
            <Action label="느리게 쓰기" disabled={locked} onClick={() => setSlow(r)} />
          </div> },
        ]} />
      </section>
      <section className="admin-live-section">
        <h2>채팅이 정지된 회원</h2>
        <DataTable<ChatRestriction> items={state.restrictions} rowKey={r => r.authorId} label="채팅이 정지된 회원 목록" columns={[
          { label: '회원', render: r => r.nickname ?? '알 수 없는 회원' },
          { label: '정지 종료 (KST)', render: r => adminTime(r.until) },
          { label: '관리', render: r => <div className="flex flex-wrap gap-3">
            <Action label="기간 변경" disabled={locked} onClick={() => setRestrict({ authorId: r.authorId, name: r.nickname ?? '알 수 없는 회원' })} />
            <Action label="정지 해제" disabled={locked} onClick={() => send('lift-author', '채팅 정지 해제', r.nickname ?? '알 수 없는 회원', { authorId: r.authorId })} />
          </div> },
        ]} />
      </section>
      <Terms terms={state.terms} />
      <section className="admin-live-section">
        <header className="admin-section-heading justify-between"><h2>채팅 봇</h2><button type="button" className="admin-button justify-center whitespace-nowrap" disabled={locked} onClick={() => setBot({ item: null })}>봇 등록</button></header>
        <DataTable<ChatBot> items={state.bots} rowKey={r => r.id} label="채팅 봇 목록" columns={[
          { label: '봇', render: r => <span>{r.name}<small>{r.id}</small></span> },
          { label: '상태', render: r => <StateBadge value={r.enabled ? 'active' : 'disabled'} label={r.enabled ? '켜짐' : '꺼짐'} /> },
          { label: '최소 간격', render: r => `${adminAmount(r.minIntervalSeconds)}초` },
          { label: '관리', render: r => <div className="flex flex-wrap gap-3">
            <Action label={r.enabled ? '끄기' : '켜기'} danger={r.enabled} disabled={locked} onClick={() => send('save-bot', r.enabled ? '채팅 봇 끄기' : '채팅 봇 켜기', r.name, { id: r.id, name: r.name, enabled: !r.enabled, minIntervalSeconds: r.minIntervalSeconds }, { before: { ...r } })} />
            <Action label="수정" disabled={locked} onClick={() => setBot({ item: r })} />
          </div> },
        ]} />
      </section>
    </>}
    {restrict && <RestrictDialog author={restrict} onClose={() => setRestrict(null)} />}
    {slow && <SlowDialog room={slow} onClose={() => setSlow(null)} />}
    {bot && <BotDialog bot={bot.item} onClose={() => setBot(null)} />}
  </>
}

/** Open reports on the first screen. The server sends no total, so past one page this says "이상". Nothing is shown when it cannot be read. */
export function AdminChatBacklog() {
  const { revision } = useAdminCommands()
  const { data } = useAdminRead<{ items: ChatCase[]; next: string | null }>('/chat/cases?status=open&limit=100', revision, 60_000)
  if (!data) return null
  return <section className="admin-live-section" aria-label="처리할 채팅 신고">
    <header className="admin-section-heading justify-between"><h2>처리할 채팅 신고 {adminAmount(data.items.length)}건{data.next && ' 이상'}</h2><Link className="admin-button justify-center whitespace-nowrap" to="/admin/chat">신고 보기</Link></header>
  </section>
}
