import type { CalendarEvent } from './calendar-demo'
// Schedule dates verified against central-bank calendars on 2026-10-28.
// Rate values remain UI fixtures, not live official rates or market consensus.
const fed = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'
const bok = 'https://www.bok.or.kr/portal/main/contents.do?menuNo=200755'
const boj = 'https://www.boj.or.jp/en/mopo/mpmsche_minu/'
const ecb = 'https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html'
const boe = 'https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates'
function policy(id: string, date: string, time: string, country: CalendarEvent['country'], title: string, agency: string, source: string, description: string, watch: string, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {id,date,time,country,title,agency,source,description,watch,category:'경제지표',sector:'통화정책',importance:3,period:'2026년 10월 회의',unit:'정책 설명',actual:'—',forecast:'—',previous:'—',status:time==='시각 미정'?'시각 미정':'발표 예정',releaseFormat:'text',...extra}
}
export const policyEvents: CalendarEvent[] = [
  policy('us-fomc-rate','2026-10-29','03:00','us','FOMC 금리 결정','미국 연방준비제도',fed,'연방공개시장위원회가 연방기금금리 목표 범위와 통화정책 방향을 결정합니다. 미국 현지 10월 27~28일 회의 결과입니다.','인상·동결·인하와 성명서의 물가·고용 판단을 함께 읽습니다. 10월 회의는 정례 경제전망·점도표 발표 회의가 아닙니다.',{releaseFormat:'value',unit:'% · 목표 범위 상단',forecast:'3.75%',previous:'3.75%'}),
  policy('us-fomc-press','2026-10-29','03:30','us','연준 의장 기자회견','미국 연방준비제도',fed,'금리 결정 후 의장이 정책 판단의 배경을 설명하고 기자들의 질문에 답합니다.','성명서에 없는 판단 조건과 물가·고용 위험의 균형을 확인합니다. 발언을 다음 회의의 확정된 결정으로 해석하지 않습니다.'),
  policy('us-fomc-minutes','2026-11-19','04:00','us','FOMC 의사록 공개','미국 연방준비제도',fed,'10월 27~28일 회의에서 있었던 정책 토론을 정리한 기록입니다. 새로운 금리를 결정하는 일정은 아닙니다.','위원 간 의견 차이와 향후 결정의 조건을 봅니다. 회의 이후 발표된 경제지표는 당시 논의에 반영되지 않았을 수 있습니다.'),
  policy('kr-bok-rate','2026-10-22','시각 미정','kr','한국은행 기준금리 결정','한국은행 금융통화위원회',bok,'금융통화위원회가 한국은행 기준금리와 통화정책 방향을 결정합니다.','물가·성장뿐 아니라 가계부채·주택시장·환율 등 금융안정 판단과 소수의견을 함께 확인합니다.',{releaseFormat:'value',unit:'%',actual:'2.50%',forecast:'2.50%',previous:'2.50%',status:'발표 완료'}),
  policy('kr-bok-press','2026-10-22','시각 미정','kr','한국은행 총재 기자간담회','한국은행',bok,'통화정책방향 결정 후 총재가 결정 배경을 설명하는 기자간담회입니다.','금리 결정의 이유와 향후 판단 조건을 확인합니다. 조건부 전망은 금리 변경을 약속하는 발언과 구분합니다.',{status:'발표 완료'}),
  policy('jp-boj-rate','2026-10-30','시각 미정','jp','BOJ 정책금리 결정','일본은행',boj,'10월 29~30일 금융정책결정회의에서 일본의 통화정책 방향을 결정합니다. 발표 시각은 고정되어 있지 않습니다.','정책금리와 함께 국채 매입 방침·임금·물가 전망을 확인합니다. 경제·물가 전망보고서의 판단도 함께 읽습니다.',{releaseFormat:'value',unit:'%',forecast:'0.75%',previous:'0.75%'}),
  policy('jp-boj-opinions','2026-11-10','08:50','jp','BOJ 주요 의견 공개','일본은행',boj,'10월 회의의 주요 정책 의견을 요약한 자료입니다. 전체 의사록보다 먼저 공개됩니다.','정책 정상화의 조건과 위원들의 위험 판단을 살펴봅니다. 요약된 의견의 개수를 다음 금리 결정의 표결로 단정하지 않습니다.'),
  policy('jp-boj-minutes','2026-12-23','08:50','jp','BOJ 의사록 공개','일본은행',boj,'10월 29~30일 금융정책결정회의의 논의와 정책 판단을 담은 의사록입니다.','주요 의견 요약과 구분하고, 논의 시점과 공개 시점 사이 경제환경의 변화를 고려합니다.'),
  policy('eu-ecb-press','2026-10-29','22:45','eu','ECB 총재 기자회견','유럽중앙은행 ECB',ecb,'정책이사회 금리 결정 후 유로존 통화정책 판단을 설명하는 기자회견입니다.','임금·서비스 물가와 성장 위험을 어떻게 평가하는지 확인합니다. 금리 결정과 기자회견 발언은 별도로 읽습니다.'),
  policy('gb-boe-rate','2026-11-05','시각 미정','gb','BOE 기준금리 결정','영란은행 BOE',boe,'통화정책위원회가 영국 기준금리를 결정합니다. 이번 회의에는 통화정책보고서도 함께 예정되어 있습니다.','금리 수준과 표결 분포, 임금·서비스 물가 및 성장 전망을 함께 확인합니다.',{period:'2026년 11월 회의',releaseFormat:'value',unit:'%',forecast:'3.75%',previous:'3.75%'}),
  policy('gb-boe-minutes','2026-11-05','시각 미정','gb','BOE 정책 요약·의사록 공개','영란은행 BOE',boe,'영란은행은 금리 결정과 함께 정책 요약 및 의사록을 공개합니다. FOMC처럼 수 주 뒤 공개하는 일정과 다릅니다.','동결·인상·인하 의견의 분포와 각 의견의 근거를 확인합니다. 같은 날 발표되는 통화정책보고서의 전망도 함께 읽습니다.',{period:'2026년 11월 회의'}),
]
