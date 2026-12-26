import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { exampleMemberId } from '../chat/chat-example'
import type { ChatDraft } from '../chat/chat-draft'
import { ChatIcon } from '../chat/ChatIcon'
import { ChatRoom } from '../chat/ChatRoom'
import { ConfirmDialog, CreateGroupDialog, InviteDialog, MembersDialog } from './GroupDialogs'
import { GroupRanking } from './GroupRanking'
import { groupLimit, people, useExampleGroups, type ExampleGroups, type Group, type Member } from './groups-example'

const ring = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--board-steel)'
const drafts = new Map<string, ChatDraft>()
function draftOf(id: string) {
  let text = ''
  const draft = drafts.get(id) ?? { read: () => text, write: (next: string) => { text = next } }
  drafts.set(id, draft)
  return draft
}

function Menu({ anchor, label, className = '', onClose, children }: { anchor: HTMLElement; label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    if (!menu.matches(':popover-open')) menu.showPopover()
    const button = anchor.getBoundingClientRect(), box = menu.getBoundingClientRect()
    menu.style.top = `${button.bottom + 4}px`
    menu.style.left = `${Math.max(12, Math.min(button.left, window.innerWidth - box.width - 12))}px`
    menu.querySelector('button')?.focus()
  }, [anchor])
  return <div ref={ref} popover="auto" className={`chat-menu ${className}`} role="group" aria-label={label} onToggle={event => { if (event.newState === 'closed') onClose() }}>{children}</div>
}

function GroupRoom({ group, talk }: { group: Group; talk: ExampleGroups['talk'] }) {
  const [blocked, setBlocked] = useState<string[]>([])
  return <ChatRoom draft={draftOf(group.id)} status="ready" messages={group.messages.filter(message => !blocked.includes(message.sender.id))} writer={{ state: 'open' }} signedIn authorId={exampleMemberId}
    hasOlder={false} onOlder={async () => {}}
    onSend={async text => {
      talk(group.id, list => {
        const seq = (list.at(-1)?.seq ?? 0) + 1
        return [...list, { id: `group-${seq}`, seq, change: seq, sender: { kind: 'member', id: exampleMemberId, name: '조용한 여우' }, text, data: null, at: new Date().toISOString() }]
      })
      return { posted: true }
    }}
    onRemove={async message => { talk(group.id, list => list.filter(item => item.id !== message.id)); return null }}
    onReport={async () => null}
    onBlock={async message => { setBlocked(list => [...list, message.sender.id]); return null }}
    onUnblock={async message => { setBlocked(list => list.filter(id => id !== message.sender.id)); return null }} />
}

type Open = { menu: 'groups' | 'group'; anchor: HTMLElement } | { dialog: 'create' | 'invite' | 'members' | 'leave' | 'renew' } | { remove: Member } | null

/**
 * DEVELOPMENT ONLY. The draft of the friend groups inside the chat column: ?groups=demo, with &mine=none for somebody without a group.
 * `room` is the chat of everyone as it is; `viewers` and `fold` belong to its header.
 */
export default function GroupsExample({ room, viewers, fold }: { room: ReactNode; viewers: ReactNode; fold: ReactNode }) {
  const groups = useExampleGroups(new URLSearchParams(useLocation().search).get('mine') === 'none')
  const [open, setOpen] = useState<Open>(null)
  const { group, tab } = groups, close = () => setOpen(null), dialog = open && 'dialog' in open ? open.dialog : null
  const item = (label: string, next: Open) => <button type="button" onClick={() => setOpen(next)}>{label}</button>
  const owner = group?.owner === exampleMemberId
  return <>
    <header className="chat-header">
      <div className="flex min-w-0 items-center"><h2 className="sr-only">채팅</h2>
        <div className="-ml-2 flex flex-none" role="group" aria-label="채팅 고르기">{([['all', '전체'], ['group', '그룹']] as const).map(([key, label]) =>
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => groups.show(key)} className={`h-9 w-auto px-2 text-[16px] text-muted hover:text-foreground aria-pressed:font-[650] aria-pressed:text-foreground ${ring}`}>{label}</button>)}</div>
        <div className="ml-1.5 min-w-0">{tab === 'all' && viewers}</div></div>
      {fold}
    </header>
    {tab === 'all' ? room : !group
      ? <div className="grid flex-1 place-items-center p-6"><button type="button" onClick={() => setOpen({ dialog: 'create' })} className={`h-11 cursor-pointer rounded-[10px] bg-(--orne-brand-navy) px-6 text-[14px] font-semibold text-(--orne-paper) dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy) ${ring}`}>그룹 만들기</button></div>
      : <>
        <div className="flex h-10 flex-none items-center gap-1 px-2 pt-1">
          <button type="button" aria-haspopup="true" aria-label={`${group.name}, 그룹 바꾸기`} onClick={event => setOpen({ menu: 'groups', anchor: event.currentTarget })} className={`flex h-8 min-w-0 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[14px] font-[650] hover:bg-(--board-hover) ${ring}`}>
            <span className="truncate"><bdi>{group.name}</bdi></span>
            <svg className="flex-none text-muted" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <span className="flex-none text-[12px] text-muted">{people(group).length}명</span>
          <button type="button" aria-haspopup="true" aria-label="그룹 메뉴" onClick={event => setOpen({ menu: 'group', anchor: event.currentTarget })} className={`ml-auto grid size-8 flex-none cursor-pointer place-items-center rounded-[7px] text-muted hover:bg-(--board-hover) hover:text-foreground [&_svg]:size-[18px] ${ring}`}><ChatIcon name="more" /></button>
        </div>
        <GroupRanking group={group} />
        <GroupRoom key={group.id} group={group} talk={groups.talk} />
      </>}

    {open && 'menu' in open && group && (open.menu === 'groups'
      ? <Menu key="groups" anchor={open.anchor} label="그룹 바꾸기" className="w-[220px]" onClose={close}>
        {groups.groups.map(one => <button key={one.id} type="button" aria-pressed={one.id === group.id} className="truncate aria-pressed:font-semibold" onClick={() => { groups.choose(one.id); close() }}>{one.name}</button>)}
        {groups.groups.length < groupLimit && <div className="mt-1.5 border-t border-(--ob-border) pt-1.5 text-(--ob-text-muted)">{item('그룹 만들기', { dialog: 'create' })}</div>}
      </Menu>
      : <Menu key="group" anchor={open.anchor} label="그룹 메뉴" onClose={close}>
        {item('친구 초대', { dialog: 'invite' })}{item('멤버', { dialog: 'members' })}{owner && item('링크 바꾸기', { dialog: 'renew' })}{item('나가기', { dialog: 'leave' })}
      </Menu>)}
    {dialog === 'create' && <CreateGroupDialog onClose={close} onCreate={name => { groups.create(name); setOpen({ dialog: 'invite' }) }} />}
    {group && dialog === 'invite' && <InviteDialog group={group} onClose={close} />}
    {group && dialog === 'members' && <MembersDialog group={group} onClose={close} onRemove={member => setOpen({ remove: member })} />}
    {group && dialog === 'renew' && <ConfirmDialog title="초대 링크를 바꿀까요?" text="지금 링크로는 더 들어올 수 없어요." action="바꾸기" onClose={close} onConfirm={() => { groups.renew(group.id); setOpen({ dialog: 'invite' }) }} />}
    {group && dialog === 'leave' && <ConfirmDialog title={`${group.name}에서 나갈까요?`} action="나가기" onClose={close} onConfirm={() => { groups.leave(group.id); close() }} />}
    {group && open && 'remove' in open && <ConfirmDialog title={`${open.remove.name}님을 내보낼까요?`} action="내보내기" onClose={() => setOpen({ dialog: 'members' })} onConfirm={() => { groups.remove(group.id, open.remove.id); setOpen({ dialog: 'members' }) }} />}
  </>
}
