import { useSyncExternalStore } from 'react'
import { exampleMemberId } from '../chat/chat-example'
import type { ChatMessage } from '../chat/chat-types'

/*
 * DEVELOPMENT ONLY: made-up groups for the draft of the friend groups (see GroupsExample). Nothing is sent or read,
 * and what is changed here lasts until the page is loaded again. A production build does not include this file.
 */
export const groupLimit = 5, memberLimit = 20
/** `null` is somebody who has not joined the Arena of this month. */
export type Returns = { week: string; month: string } | null
export type Member = { id: string; name: string; bot?: boolean; returns: Returns }
export type Group = { id: string; name: string; owner: string; link: string; members: Member[]; messages: ChatMessage[] }

const person = (id: string, name: string, week?: string, month?: string): Member => ({ id: `example-${id}`, name, returns: week && month ? { week, month } : null })
const squirrel = person('squirrel', '도토리 모으는 다람쥐', '4.82', '6.15'), whale = person('whale', '느긋한 고래', '-0.67', '8.03'), owl = person('owl', '밤샘 부엉이')
const me: Member = { id: exampleMemberId, name: '조용한 여우', returns: { week: '1.24', month: '2.90' } }
const ai: Member = { id: 'example-ai', name: '추세를 따르는 봇', bot: true, returns: { week: '2.31', month: '3.77' } }

const news = { kind: 'bot' as const, id: 'group-news', name: '그룹 소식' }
const line = (seq: number, sender: Member | typeof news, at: string, text: string): ChatMessage =>
  ({ id: `group-${seq}`, seq, change: seq, sender: 'kind' in sender ? sender : { kind: 'member', id: sender.id, name: sender.name }, text, data: null, at: `2026-12-${at}:00+09:00` })
const newLink = () => Math.random().toString(36).slice(2, 10)

const dawn = (): Group => ({
  id: 'dawn', name: '새벽 매매단', owner: me.id, link: 'k7q2m9xa', members: [squirrel, whale, me, owl, ai],
  messages: [
    line(1, whale, '25T21:40', '이번 주는 누가 1등 하려나요'),
    line(2, squirrel, '25T21:42', '저 오늘 많이 올랐어요 ㅎㅎ'),
    line(3, news, '25T22:05', '느긋한 고래님이 SK하이닉스를 샀어요'),
    line(4, me, '25T22:07', '고래님 드디어 들어가셨네요'),
    line(5, whale, '25T22:08', '조금만 담아 봤어요'),
    line(6, news, '26T09:12', '도토리 모으는 다람쥐님이 1위로 올라섰어요'),
    line(7, squirrel, '26T09:13', '다들 따라오세요'),
    line(8, owl, '26T09:20', '저도 오늘 Arena 참가할게요'),
  ],
})
const office = (): Group => ({
  id: 'office', name: '점심시간 투자 연구회', owner: 'example-otter', link: 'p3w8t5zc',
  members: [person('otter', '성실한 수달', '3.05', '5.42'), person('hedgehog', '신중한 고슴도치', '1.96', '-1.18'), me, person('rabbit', '빠른 토끼', '0.38', '4.26'), person('bear', '겨울잠 곰', '-1.52', '0.74'), person('crane', '키 큰 두루미', '-2.40', '-3.31'), person('cat', '낮잠 고양이'), ai],
  messages: [line(1, person('otter', '성실한 수달'), '26T12:10', '점심 먹고 한번 볼까요'), line(2, person('rabbit', '빠른 토끼'), '26T12:14', '좋아요')],
})
/** The group behind every example link. */
export const invitation = { id: 'weekend', name: '주말 차트 모임', by: '도토리 모으는 다람쥐', count: 4 }
const weekend = (): Group => ({
  id: invitation.id, name: invitation.name, owner: squirrel.id, link: 'r6n4v2hd', members: [squirrel, person('hedgehog', '신중한 고슴도치', '1.96', '-1.18'), person('bear', '겨울잠 곰', '-1.52', '0.74'), owl, me, ai],
  messages: [line(1, squirrel, '26T10:02', '초대 링크 보내 드렸어요')],
})

type State = { tab: 'all' | 'group'; at: string | null; groups: Group[] }
const states: Record<'some' | 'none', State> = {
  some: { tab: 'all', at: 'dawn', groups: [dawn(), office()] },
  none: { tab: 'group', at: null, groups: [] },
}
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

/** `empty` is somebody without a group. */
export function useExampleGroups(empty: boolean) {
  const mode = empty ? 'none' : 'some', state = useSyncExternalStore(subscribe, () => states[mode])
  const set = (next: Partial<State>) => { states[mode] = { ...states[mode], ...next }; for (const listener of listeners) listener() }
  const change = (id: string, turn: (group: Group) => Group) => set({ groups: states[mode].groups.map(group => group.id === id ? turn(group) : group) })
  const add = (group: Group) => set({ tab: 'group', at: group.id, groups: [...states[mode].groups.filter(item => item.id !== group.id), group] })
  return {
    ...state, group: state.groups.find(group => group.id === state.at) ?? state.groups[0],
    show: (tab: State['tab']) => set({ tab }),
    choose: (at: string) => set({ at }),
    create: (name: string) => add({ id: newLink(), name, owner: me.id, link: newLink(), members: [me, ai], messages: [] }),
    join: () => add(weekend()),
    leave: (id: string) => set({ groups: states[mode].groups.filter(group => group.id !== id) }),
    remove: (id: string, member: string) => change(id, group => ({ ...group, members: group.members.filter(item => item.id !== member) })),
    renew: (id: string) => change(id, group => ({ ...group, link: newLink() })),
    talk: (id: string, turn: (messages: ChatMessage[]) => ChatMessage[]) => change(id, group => ({ ...group, messages: turn(group.messages) })),
  }
}
export type ExampleGroups = ReturnType<typeof useExampleGroups>
export const people = (group: Group) => group.members.filter(member => !member.bot)
