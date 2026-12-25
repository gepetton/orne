import type { ChatMessage } from './chat-types'

/**
 * EXAMPLE conversation for the development preview only (see ChatExample).
 * Nobody wrote these lines and no price here is real. A production build does not include this file.
 */
export const exampleMemberId = 'example-me'

const member = (id: string, name: string) => ({ kind: 'member' as const, id: `example-${id}`, name })
const whale = member('whale', '느긋한 고래')
const squirrel = member('squirrel', '도토리 모으는 다람쥐')
const owl = member('owl', '밤샘 부엉이')
const me = member('me', '조용한 여우')
const bot = { kind: 'bot' as const, id: 'price', name: '시세 봇' }

const line = (seq: number, sender: ChatMessage['sender'], at: string, text: string, data: unknown = null): ChatMessage =>
  ({ id: `example-${seq}`, seq, change: seq, sender, text, data, at: `2026-12-${at}:00+09:00` })

export const exampleOlder: ChatMessage[] = [
  line(1, owl, '24T21:02', '크리스마스이브에도 차트 보는 사람 있나요'),
  line(2, whale, '24T21:04', '여기 있습니다'),
  line(3, squirrel, '24T21:05', '저도요 ㅎㅎ'),
  line(4, owl, '24T21:11', '다들 메리 크리스마스예요'),
]

export const exampleMessages: ChatMessage[] = [
  line(5, whale, '24T23:40', '오늘 거래량이 확 줄었네요'),
  line(6, squirrel, '24T23:42', '연말이라 그런 것 같아요'),
  line(7, squirrel, '24T23:42', '저는 모의매매만 조금 해 봤어요'),
  line(8, bot, '25T00:10', '삼성전자가 10.4% 떨어졌습니다', { type: 'price-move', v: 1, name: '삼성전자', changeRate: '-10.4' }),
  line(9, owl, '25T00:11', '갑자기 많이 빠지네요'),
  line(10, whale, '25T00:12', '밤에는 거래가 얇아서 조금만 팔아도 크게 움직여요.\n아침까지 지켜보려고요.'),
  line(11, me, '25T00:14', '저도 일단 지켜볼게요'),
  line(12, me, '25T00:14', '알림 켜 두고 자야겠어요'),
  line(13, squirrel, '25T00:20', '좋은 생각이에요. 저도 이만 자러 갑니다'),
  line(14, bot, '25T09:03', 'SK하이닉스가 5.2% 올랐습니다', { type: 'price-move', v: 1, name: 'SK하이닉스', changeRate: '5.2' }),
  line(15, owl, '25T09:05', '아침부터 반등하네요'),
]

export const exampleFew: ChatMessage[] = [
  line(5, whale, '24T23:40', '안녕하세요. 여기 채팅이 생겼네요'),
  line(8, bot, '25T00:10', '삼성전자가 10.4% 떨어졌습니다', { type: 'price-move', v: 1, name: '삼성전자', changeRate: '-10.4' }),
]
