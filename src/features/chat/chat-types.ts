/** One line of the room, in the shape the server sends it. */
export type ChatMessage = {
  id: string
  /** Place in the room. */
  seq: number
  /** Number of the last change to this line; it grows when the line is altered. */
  change: number
  sender: { kind: 'member' | 'bot' | 'system'; id: string; name: string }
  text: string
  data: unknown
  at: string
}

/** Whether the reader can write; a closed box says why in one line. */
export type ChatWriter = { state: 'open' } | { state: 'guest' | 'signup' } | { state: 'closed'; message: string }
/** What became of a line: posted, or refused with a notice and possibly a wait before the next try. */
export type ChatSendResult = { posted: true; waitMs?: number } | { posted: false; message: string; waitMs?: number }

export const chatTextLimit = 300
export const chatLineLimit = 5

export const reportReasons = {
  abuse: '욕설이나 비방',
  spam: '도배나 광고',
  investment_solicitation: '투자 권유나 리딩방 유도',
  false_information: '허위 사실',
  personal_information: '개인정보 노출',
  sexual_or_illegal: '음란물이나 불법 정보',
  other: '기타',
} as const
export type ReportReason = keyof typeof reportReasons
export type ReportTarget = { kind: 'message' | 'member'; message: ChatMessage }

/** A bot's price card, or null when the line should show its text instead. */
export function priceMove(message: ChatMessage): { name: string; changeRate: string } | null {
  if (message.sender.kind !== 'bot' || !message.data || typeof message.data !== 'object') return null
  const { type, v, name, changeRate } = message.data as Record<string, unknown>
  return type === 'price-move' && v === 1 && typeof name === 'string' && typeof changeRate === 'string' && /^-?\d+(?:\.\d+)?$/.test(changeRate)
    ? { name, changeRate } : null
}
