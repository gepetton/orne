import { MemberApiError } from '../account/api'

/** One reported message or member. The text is what the member wrote: show it as text only. */
export type ChatCase = {
  id: string; kind: 'message' | 'member'; status: 'open' | 'closed'; result: string | null
  messageId: string | null; messageStatus: string | null; room: string | null; text: string | null; writtenAt: string | null
  authorId: string | null; nickname: string | null; restrictedUntil: string | null
  reports: number; countedReports: number; reasons: string[]; openedAt: string; closedAt: string | null
}
export type ChatRoom = { id: string; locked: boolean; slowSeconds: number }
export type ChatBot = { id: string; name: string; enabled: boolean; minIntervalSeconds: number }
export type ChatRestriction = { authorId: string; nickname: string | null; until: string }
export type ChatState = { rooms: ChatRoom[]; bots: ChatBot[]; terms: string[]; restrictions: ChatRestriction[] }

/** An API from before the chat has no such address. */
export const chatAbsent = (error: unknown) => error instanceof MemberApiError && error.status === 404

export const chatFieldLabels: Record<string, string> = {
  messageId: '메시지 번호', caseId: '신고 번호', authorId: '작성자 번호', until: '정지 종료 (KST)', restricted: '정지로 처리',
  room: '채팅방', locked: '방 잠금', slowSeconds: '느리게 쓰기 (초)', term: '금지어', banned: '금지',
  id: '봇 ID', name: '봇 이름', enabled: '켜기', minIntervalSeconds: '최소 간격 (초)',
}
export const chatResultLabels: Record<string, string> = { dismissed: '문제 없음', restored: '다시 보임', deleted: '글 삭제', restricted: '채팅 정지' }
export const chatMessageLabels: Record<string, string> = { visible: '보임', held: '가려짐', deleted: '삭제됨' }
export const chatRoomName = (id: string) => id === 'main' ? '전체 채팅방' : id
