import { MemberApiError } from '../../lib/account/api'

const untilFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** One line for each refusal of the chat API. `until` is when the refusal ends, if the server said so. */
export function chatRefusal(code: string, until?: string | null): string {
  switch (code) {
    case 'INVALID_CHAT_TEXT': return '보낼 수 없는 글이에요. 300자, 5줄까지 쓸 수 있어요.'
    case 'CHAT_CONSENT_REQUIRED': return '채팅을 쓰려면 새 약관에 동의해야 해요.'
    case 'CHAT_NEW_MEMBER': return '가입하고 10분 뒤부터 쓸 수 있어요.'
    case 'CHAT_RESTRICTED': return until && !Number.isNaN(Date.parse(until))
      ? `운영 정책에 따라 ${untilFormat.format(new Date(until))}까지 채팅을 쓸 수 없어요.` : '운영 정책에 따라 채팅을 쓸 수 없어요.'
    case 'MEMBER_SUSPENDED': return '이용이 정지된 계정이에요.'
    case 'MEMBER_NOT_REGISTERED': return '가입을 마치면 대화에 참여할 수 있어요.'
    case 'RESOURCE_NOT_FOUND': return '이미 사라진 글이거나 회원이에요.'
    case 'CHAT_ROOM_LOCKED': return '지금은 운영자가 대화를 잠시 멈췄어요.'
    case 'CHAT_TEXT_REPEATED': return '방금 같은 글을 보냈어요.'
    case 'CHAT_KEY_CONFLICT': return '다시 보내 주세요.'
    case 'CHAT_NOT_REPORTABLE': return '신고할 수 없는 글이에요.'
    case 'CHAT_CONTACT_NOT_ALLOWED': return '전화번호나 메신저 초대 주소는 보낼 수 없어요.'
    case 'CHAT_TEXT_NOT_ALLOWED': return '쓸 수 없는 표현이 있어요.'
    case 'FEATURE_CLOSED': return '지금은 채팅을 쓸 수 없어요.'
    default: return '연결을 확인하고 다시 시도해 주세요.'
  }
}
export function chatErrorText(error: unknown): string {
  if (!(error instanceof MemberApiError)) return chatRefusal('')
  if (error.status === 401) return '로그인하면 대화에 참여할 수 있어요.'
  if (error.status === 429) return '요청이 많아요. 잠시 후 다시 시도해 주세요.'
  return chatRefusal(error.code)
}
export const chatResending = '대화가 몰리고 있어요. 다시 보내는 중이에요.'
export const chatUnconfirmed = '보냈는지 확인하지 못했어요. 다시 보내도 한 번만 올라가요.'
