import { useState } from 'react'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToast } from '../../shared/ui/Toast'
import { exampleMemberId } from '../chat/chat-example'
import { memberLimit, people, type Group, type Member } from './groups-example'

const mainButton = 'min-h-[46px] w-full cursor-pointer rounded-[10px] bg-(--orne-brand-navy) font-semibold text-(--orne-paper) disabled:cursor-default disabled:opacity-40 dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy)'

export function CreateGroupDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState(''), given = name.trim()
  return <FeatureDialog title="그룹 만들기" onClose={onClose} className="chat-dialog">
    <form className="feature-dialog-content" onSubmit={event => { event.preventDefault(); if (given) onCreate(given) }}>
      <input type="text" aria-label="그룹 이름" placeholder="그룹 이름" autoFocus maxLength={20} autoComplete="off" value={name} onChange={event => setName(event.target.value)}
        className="mt-1 mb-4 h-12 w-full rounded-[10px] border border-(--ob-border) bg-transparent px-3.5 text-[15px] placeholder:text-(--ob-text-muted) focus-visible:border-(--orne-brand-steel) focus-visible:outline-0" />
      <button type="submit" className={mainButton} disabled={!given}>만들기</button>
    </form>
  </FeatureDialog>
}

export function InviteDialog({ group, onClose }: { group: Group; onClose: () => void }) {
  const [showToast] = useToast()
  const link = `${window.location.origin}/?groups=demo&invite=${group.link}`
  const copy = () => navigator.clipboard.writeText(link).then(() => showToast('링크를 복사했습니다.', 'info', 2400), () => showToast('링크를 복사하지 못했습니다.'))
  return <FeatureDialog title="친구 초대" onClose={onClose} className="chat-dialog">
    <div className="feature-dialog-content">
      <p className="font-semibold"><bdi>{group.name}</bdi></p>
      <p className="mt-2 mb-4 truncate rounded-[10px] bg-(--ob-feature-well) px-3.5 py-2.5 text-[13px] text-(--ob-text-muted)">{link.replace(/^https?:\/\//, '')}</p>
      <div className="grid gap-2">
        <button type="button" className={mainButton} onClick={() => { void copy() }}>링크 복사</button>
        <button type="button" className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-(--orne-kakao) font-semibold text-(--orne-ink)" onClick={() => showToast('시안에서는 보내지 않습니다.', 'info', 2400)}>
          <img src="/assets/social/kakaotalk-official.png" width="20" height="20" alt="" />카카오톡으로 보내기</button>
      </div>
    </div>
  </FeatureDialog>
}

export function MembersDialog({ group, onClose, onRemove }: { group: Group; onClose: () => void; onRemove: (member: Member) => void }) {
  const members = people(group), owner = group.owner === exampleMemberId
  return <FeatureDialog title={<>멤버 <span className="font-normal text-(--ob-text-muted)">{members.length}/{memberLimit}</span></>} onClose={onClose} className="chat-dialog">
    <ul className="feature-dialog-content">{members.map(member => <li key={member.id} className="flex min-h-12 items-center gap-2">
      <span className="min-w-0 truncate"><bdi>{member.name}</bdi></span>
      {(member.id === group.owner || member.id === exampleMemberId) && <span className="flex-none text-[12px] text-(--ob-text-muted)">{member.id === group.owner ? '방장' : '나'}</span>}
      {owner && member.id !== exampleMemberId && <button type="button" aria-label={`${member.name} 내보내기`} className="ml-auto h-9 flex-none cursor-pointer rounded-lg px-2.5 text-[13px] text-(--ob-text-muted) hover:bg-(--ob-feature-well) hover:text-(--ob-text)" onClick={() => onRemove(member)}>내보내기</button>}
    </li>)}</ul>
  </FeatureDialog>
}

export function ConfirmDialog({ title, text, action, onClose, onConfirm }: { title: string; text?: string; action: string; onClose: () => void; onConfirm: () => void }) {
  return <FeatureDialog title={title} variant="confirmation" onClose={onClose} className="chat-dialog">
    <div className="feature-dialog-content">
      {text && <p>{text}</p>}
      <div className="chat-dialog-actions">
        <button type="button" onClick={onClose}>취소</button>
        <button type="button" data-main="" onClick={onConfirm}>{action}</button>
      </div>
    </div>
  </FeatureDialog>
}
