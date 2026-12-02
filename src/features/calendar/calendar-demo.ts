import { policyEvents } from './calendar-policy-demo'
// Synthetic UI fixtures, frozen at 2026-10-22 14:30 KST.
// Dates, forecasts, reported values and revisions are not a real economic calendar.
export const countries = [
  { id: 'kr', name: '한국', currency: 'KRW' },
  { id: 'us', name: '미국', currency: 'USD' },
  { id: 'eu', name: '유로존', currency: 'EUR' },
  { id: 'jp', name: '일본', currency: 'JPY' },
  { id: 'cn', name: '중국', currency: 'CNY' },
  { id: 'gb', name: '영국', currency: 'GBP' },
] as const
export type CountryCode = typeof countries[number]['id']
export type CalendarEvent = {
  id: string; date: string; time: string; country: CountryCode; title: string
  category: '경제지표' | '기업 실적'; sector: string; importance: 1 | 2 | 3
  period: string; unit: string; actual: string; forecast: string; previous: string
  agency: string; description: string; watch: string; status: '발표 완료' | '발표 예정' | '시각 미정'
  releaseFormat?: 'value' | 'text'; source?: string
  revisedFrom?: string; related?: { label: string; path: string }; ticker?: string
}
const event = (id: string, date: string, time: string, country: CountryCode, title: string, values: Partial<CalendarEvent>): CalendarEvent => ({
  id,date,time,country,title,category:'경제지표',sector:'경기',importance:2,period:'2026년 9월',unit:'%',actual:'—',forecast:'—',previous:'—',agency:'',description:'',watch:'',status:date < '2026-10-22' || (date === '2026-10-22' && time < '14:30') ? '발표 완료' : '발표 예정',...values,
})
export const calendarEvents: CalendarEvent[] = [
  ...policyEvents,
  event('cn-gdp','2026-10-19','11:00','cn','국내총생산 GDP',{importance:3,period:'2026년 3분기',unit:'% · 전년 동기 대비',actual:'4.7%',forecast:'4.6%',previous:'4.8%',agency:'중국 국가통계국',description:'중국 내에서 생산된 재화와 서비스의 부가가치 합계예요.',watch:'성장률과 함께 소비·투자·수출의 기여도를 살펴보세요.'}),
  event('us-industrial','2026-10-19','22:15','us','산업생산',{actual:'0.2%',forecast:'0.1%',previous:'-0.1%',unit:'% · 전월 대비',agency:'미국 연방준비제도',description:'제조업·광업·전력 산업의 생산량 변화를 측정해요.',watch:'제조업 생산과 설비가동률을 함께 살펴보세요.'}),
  event('kr-import','2026-10-20','06:00','kr','수입물가지수',{sector:'물가',actual:'0.4%',forecast:'—',previous:'-0.3%',agency:'한국은행',unit:'% · 전월 대비',description:'국내로 수입되는 상품의 가격 변화를 원화 기준으로 측정해요.',watch:'원자재 가격과 원/달러 환율 변화를 함께 살펴보세요.'}),
  event('cn-lpr','2026-10-20','10:00','cn','대출우대금리 LPR · 1년',{sector:'금리',importance:3,period:'2026년 10월',actual:'3.00%',forecast:'3.00%',previous:'3.00%',agency:'중국 전국은행간동업차입센터',description:'은행 대출의 기준이 되는 1년 만기 대출우대금리예요.',watch:'5년 만기 LPR과 함께 정책 방향을 살펴보세요.'}),
  event('jp-trade','2026-10-21','08:50','jp','무역수지',{actual:'-2,800억',forecast:'-3,000억',previous:'-3,200억',unit:'엔',agency:'일본 재무성',description:'수출액에서 수입액을 뺀 금액이에요.',watch:'수지와 함께 수출입 금액의 변화를 확인하세요.'}),
  event('gb-cpi','2026-10-21','15:00','gb','소비자물가지수 CPI',{sector:'물가',importance:3,actual:'2.8%',forecast:'2.9%',previous:'3.0%',unit:'% · 전년 대비',agency:'영국 통계청',description:'가계가 구매하는 상품과 서비스의 가격 변화를 나타내요.',watch:'서비스 물가와 에너지를 제외한 근원 물가도 함께 보세요.'}),
  event('kr-ppi','2026-10-22','06:00','kr','생산자물가지수 PPI',{sector:'물가',actual:'0.2%',forecast:'0.1%',previous:'0.1%',unit:'% · 전월 대비',agency:'한국은행',description:'국내 생산자가 공급하는 상품과 서비스의 가격 변화를 나타내요. 소비자물가에 앞서 비용 압력을 살펴볼 때 참고해요.',watch:'석유·화학제품, 전력·가스 등 세부 품목의 움직임을 함께 확인하세요.',related:{label:'한국은행 기준금리',path:'/markets/demo-bok-policy'}}),
  event('jp-flows','2026-10-22','08:50','jp','외국인 주식 순매수',{sector:'자금 흐름',importance:1,period:'10월 둘째 주',actual:'3,120억',forecast:'—',previous:'2,450억',unit:'엔 · 주간',agency:'일본 재무성',description:'비거주자의 일본 주식 순매수 금액이에요.',watch:'일주일의 수급만으로 장기 추세를 판단하기 어려워요.'}),
  event('gb-survey','2026-10-22','19:00','gb','제조업 수주 동향',{sector:'경기',importance:1,period:'2026년 10월',forecast:'-18',previous:'-20',unit:'순응답 비율 · %p',agency:'영국산업연맹 CBI',description:'제조업 기업이 응답한 수주 수준을 지수로 나타내요.',watch:'음수는 수주가 정상 수준보다 낮다는 응답이 더 많다는 뜻이에요.'}),
  event('us-claims','2026-10-22','21:30','us','신규 실업수당 청구건수',{sector:'고용',importance:3,period:'10.11 — 10.17',forecast:'22.0만',previous:'21.8만',revisedFrom:'21.6만',unit:'건 · 주간',agency:'미국 노동부',description:'처음으로 실업수당을 신청한 사람의 수예요. 주간 단위로 발표돼 미국 고용시장의 단기 변화를 살펴볼 수 있어요.',watch:'한 주의 변동보다 4주 이동평균과 연속 청구건수를 함께 보세요. 예상치와의 차이만으로 주가 방향이 정해지지는 않아요.',related:{label:'미국 실업률',path:'/markets/demo-us-unemployment'}}),
  event('us-continued','2026-10-22','21:30','us','연속 실업수당 청구건수',{sector:'고용',period:'10.04 — 10.10',forecast:'187.0만',previous:'186.2만',unit:'건 · 주간',agency:'미국 노동부',description:'실업수당을 계속 받고 있는 사람의 수예요.',watch:'신규 청구와 함께 고용 회복의 속도를 살펴보세요.'}),
  event('us-housing','2026-10-22','23:00','us','기존주택 판매',{sector:'주택',forecast:'410만',previous:'400만',unit:'건 · 계절조정 연율',agency:'미국 부동산중개인협회 NAR',description:'이전에 소유자가 있었던 주택의 판매 건수예요. 월간 판매량을 연율로 환산해 발표해요.',watch:'주택 재고·중간 판매가격·모기지 금리를 함께 살펴보세요.'}),
  event('us-gas','2026-10-22','23:30','us','천연가스 재고 증감',{sector:'에너지',forecast:'+780억',previous:'+800억',period:'10.10 — 10.16',unit:'입방피트 · 주간 증감',agency:'미국 에너지정보청 EIA',description:'미국 지하 저장시설의 천연가스 재고 증감량이에요.',watch:'기온과 계절 수요에 따라 정상 재고 수준이 달라질 수 있어요.',related:{label:'천연가스',path:'/markets/henry-hub-gas'}}),
  event('jp-cpi','2026-10-23','08:30','jp','소비자물가지수 CPI',{sector:'물가',importance:3,forecast:'2.5%',previous:'2.7%',unit:'% · 전년 대비',agency:'일본 총무성 통계국',description:'일본 가계가 구매하는 상품과 서비스의 물가 변화예요.',watch:'신선식품을 제외한 근원 지수와 함께 살펴보세요.'}),
  event('eu-pmi','2026-10-23','17:00','eu','제조업 PMI · 잠정',{importance:3,period:'2026년 10월',forecast:'49.8',previous:'49.5',unit:'지수 · 50 기준',agency:'S&P Global · Hamburg Commercial Bank',description:'유로존 제조업 구매관리자 설문을 기반으로 산출한 경기 지수예요.',watch:'50보다 높으면 전월보다 개선됐다는 응답이 더 많아요. 잠정치는 확정치에서 바뀔 수 있어요.'}),
  event('us-pmi','2026-10-23','22:45','us','서비스업 PMI · 잠정',{importance:3,period:'2026년 10월',forecast:'53.4',previous:'53.6',unit:'지수 · 50 기준',agency:'S&P Global',description:'미국 서비스업 구매관리자 설문을 기반으로 한 경기 지수예요.',watch:'신규 사업·고용·판매가격 항목을 함께 살펴보세요.'}),
  event('us-orders','2026-10-26','21:30','us','내구재 수주',{importance:3,forecast:'0.8%',previous:'-0.4%',unit:'% · 전월 대비',agency:'미국 인구조사국',description:'3년 이상 사용되는 내구재의 신규 주문 금액 변화예요.',watch:'변동성이 큰 운송장비를 제외한 수주도 확인하세요.'}),
  event('kr-gdp','2026-10-27','08:00','kr','국내총생산 GDP · 속보',{importance:3,period:'2026년 3분기',forecast:'0.5%',previous:'0.4%',unit:'% · 전기 대비',agency:'한국은행',description:'국내 경제가 생산한 부가가치의 실질 변화예요.',watch:'민간소비·설비투자·수출입의 기여도를 살펴보세요.'}),
  event('us-oil','2026-10-28','23:30','us','원유 재고 증감',{importance:3,sector:'에너지',period:'10.17 — 10.23',forecast:'-180만',previous:'+120만',unit:'배럴 · 주간 증감',agency:'미국 에너지정보청 EIA',description:'미국 상업용 원유 재고의 주간 변화예요.',watch:'정유시설 가동률과 휘발유 재고도 함께 확인하세요.',related:{label:'WTI 원유',path:'/markets/wti-spot'}}),
  event('eu-rate','2026-10-29','22:15','eu','ECB 예금금리 결정',{importance:3,sector:'금리',period:'2026년 10월',forecast:'2.00%',previous:'2.00%',agency:'유럽중앙은행 ECB',description:'은행이 유럽중앙은행에 예치하는 자금에 적용되는 금리예요.',watch:'금리와 함께 통화정책 성명·기자회견의 전망을 살펴보세요.'}),
  event('us-pce','2026-10-30','21:30','us','근원 PCE 물가지수',{importance:3,sector:'물가',forecast:'2.6%',previous:'2.7%',unit:'% · 전년 대비',agency:'미국 경제분석국 BEA',description:'식품과 에너지를 제외한 개인소비지출의 가격 변화예요.',watch:'전월 대비 수치와 소비지출 증가율을 함께 보세요.',related:{label:'근원 PCE',path:'/markets/demo-us-core-pce-yoy'}}),
  event('us-retail','2026-10-16','21:30','us','소매판매',{importance:3,actual:'0.4%',forecast:'0.3%',previous:'0.2%',unit:'% · 전월 대비',agency:'미국 인구조사국',description:'소매업의 판매 금액 변화로 소비 경기를 살펴봐요.',watch:'자동차를 제외한 수치도 함께 확인하세요.'}),
  ...[
    ['tsla','2026-10-22','장 마감 후','us','테슬라','TSLA','0.58','0.52','2분기 대비 자동차 매출과 영업이익률, 인도량을 함께 살펴보세요.'],
    ['hynix','2026-10-22','09:00','kr','SK하이닉스','000660','8,900','8,250','HBM 매출 비중, DRAM·NAND 수요와 설비투자 계획을 확인하세요.'],
    ['intc','2026-10-22','장 마감 후','us','인텔','INTC','0.12','0.09','데이터센터 사업 매출과 파운드리 손익을 함께 확인하세요.'],
    ['samsung','2026-10-29','시각 미정','kr','삼성전자','005930','1,520','1,410','반도체 사업의 영업이익과 메모리 수요 전망을 확인하세요.'],
    ['msft','2026-10-28','장 마감 후','us','마이크로소프트','MSFT','3.42','3.30','클라우드 매출 증가율과 AI 관련 설비투자를 함께 살펴보세요.'],
    ['aapl','2026-10-30','장 마감 후','us','애플','AAPL','1.72','1.64','아이폰과 서비스 매출, 지역별 매출 흐름을 확인하세요.'],
  ].map(([id,date,time,country,name,ticker,forecast,previous,watch]) => event(id,date,time,country as CountryCode,`${name} 실적 발표`,{category:'기업 실적',sector:'기업 실적',importance:3,period:'2026년 3분기',ticker,forecast,previous,actual:id==='hynix'?'9,120':'—',status:time==='시각 미정'?'시각 미정':id==='hynix'?'발표 완료':'발표 예정',unit:country==='kr'?'원 / 주 · EPS':'달러 / 주 · EPS',agency:`${name} IR`,description:'매출액·영업이익·순이익으로 성장과 수익성을 비교합니다. 영업이익률은 영업이익을 매출액으로 나눈 비율이며, EPS는 주당 이익을 확인하는 보조 항목입니다. 기업별 회계기준과 조정 여부를 맞춰 비교해야 합니다.',watch})),
]
export function countryInfo(code: CountryCode) { return countries.find(c=>c.id===code)! }
