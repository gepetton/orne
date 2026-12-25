import { disclaimer } from './policies/disclaimer'
import { bitgetSource, bitgetSourceUrl } from './market/bitget-equities'
type SourceLink = { label: string; href: string }
type Section = {
  title: string
  facts?: { label: string; value: string }[]
  paragraphs?: string[]
  sources?: SourceLink[]
}
export type PriceGuideDetails = { title: string; source?: string; sourceUrl?: string; notes: string[] }
export const priceSourcesPath = '/data-sources'
export const priceSourcesTitle = '데이터 출처와 가격 안내'
export const priceGuideSummary = [
  '화면의 추정가는 선물 호가와 환율 등을 바탕으로 계산한 참고값이며, 실제 거래가격과 다를 수 있어요.',
  '시세가 지연되거나 누락될 수 있어요. 거래 전에는 이용하는 거래기관의 가격을 확인해 주세요.',
]
/** Added to the first section of the data sources only while the server lists these stocks. */
export const withBitgetSource = (section: Section, names: string[]): Section => ({
  ...section,
  facts: [...section.facts ?? [], { label: names.join('·'), value: `${bitgetSource} 호가 중간값에 Binance 현물 USDT/USD와 Open Exchange Rates의 시간당 USD/KRW를 곱합니다. 과거 차트는 Bitget 체결 봉에 그날의 두 환율을 적용합니다.` }],
  sources: [...section.sources ?? [], { label: bitgetSource, href: bitgetSourceUrl }],
})
export const policyPages: Record<string, { title: string; introduction: string; draft?: boolean; temporary?: boolean; sections: Section[] }> = {
  disclaimer,
  'data-sources': {
    title: priceSourcesTitle,
    introduction: '마켓에서 보는 종목 가격은 오르네가 선물 호가와 환율로 계산한 추정가입니다. 아래에서 종목과 코스피의 산식, 환율의 출처와 관측 시각, 경제통계의 비교 기준을 확인할 수 있습니다.',
    sections: [
      {
        title: '종목 추정가와 통화 환산',
        facts: [
          { label: '원본 가격', value: '선물 계약의 최우선 매수·매도 호가를 평균합니다. 국내 주식 외의 종목에는 Binance USD-M Futures의 무기한선물을 사용합니다.' },
          { label: '국내 주식', value: '선물 호가 중간값을 원화로 환산합니다. 지금 적용하는 거래소와 환율은 종목 화면의 가격 안내에서 이 페이지를 열면 맨 위에 표시합니다.' },
          { label: '시간당 환율의 기준 시각', value: '가격 안내에 표시하는 Open Exchange Rates 환율 시각은 제공사가 환율을 게시한 시각입니다.' },
          { label: '국내 주식 과거 차트', value: '분봉은 수집 당시의 원화 추정가를 집계합니다. 과거 구간에는 당시의 선물 가격과 환율로 환산한 이력을 사용합니다.' },
          { label: '달러 추정가', value: '계약 호가 중간값 × Binance 현물시장의 테더 1개당 미국 달러 호가 중간값입니다. 테더(USDT)의 실제 환산율을 사용하므로 달러와 일대일로 고정되지 않습니다.' },
          { label: '달러 옆의 원화 금액', value: '같은 계약 호가를 업비트의 원화 환율로 따로 계산합니다. 두 환율의 관측 시각과 시장이 달라 일별 달러 기준환율로 환산한 결과와 차이가 날 수 있습니다.' },
          { label: '계약 단위', value: '표시값은 추종 계약 한 단위의 금액입니다. 기초 주식 한 주의 체결가, ETF의 순자산가치, 원자재 현물 인도가격과 차이가 날 수 있습니다. 개인 모의매매의 ‘주’는 주식·ETF의 모의 보유 수량을 세는 단위입니다. 주식의 의결권·배당권은 부여되지 않습니다.' },
        ],
        sources: [
          { label: 'Hyperliquid trade[XYZ] 선물 호가', href: 'https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions' },
          { label: 'ECB 공개 일별 기준환율', href: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html' },
          { label: 'Binance USD-M Futures', href: 'https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams' },
          { label: 'Binance 현물 시세', href: 'https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams' },
          { label: 'Rates by Exchangerate.dev', href: 'https://exchangerate.dev' },
          { label: 'Open Exchange Rates 시간당 USD/KRW', href: 'https://openexchangerates.org/' },
          { label: '업비트 호가', href: 'https://docs.upbit.com/kr/reference/websocket-orderbook' },
        ],
      },
      {
        title: '등락액과 등락률',
        facts: [
          { label: '등락률 계산', value: '등락액은 현재 추정가에서 기준 추정가를 뺀 값입니다. 등락률은 등락액을 기준 추정가로 나누고 100을 곱합니다. 기준가에는 당시 환율을 적용하므로 이후의 환율 변화도 반영됩니다.' },
          { label: '주식·ETF', value: '종목이 속한 시장의 현지 날짜를 기준으로 직전 거래일 정규장 마감 무렵의 추정가를 사용합니다. 미국 ETF인 SOXL과 KORU는 미국 거래일을 따릅니다. 휴장일과 조기 마감은 해당 시장의 달력을 따릅니다.' },
          { label: '국내 애프터마켓', value: '거래일 달력이 정한 한국시간 15시 30분 또는 20시 마감 직전 1분의 달러 추정가와 같은 분의 USD/KRW로 기준가를 계산합니다. 기준이 없으면 현재가만 표시합니다. 2026년 11월 20일 20시 마감에는 수동 기준환율 1,336.2원을 적용하며, 같은 분의 제공처 관측값을 확보하면 그 값을 우선합니다.' },
          { label: '가상자산·원자재 등', value: '하루 기준으로 비교하는 계약은 매일 한국시간 오전 9시(UTC 00시) 경계의 추정가와 비교합니다. 따라서 화면을 보는 시각에서 24시간 전 가격과 비교한 결과는 달라질 수 있습니다.' },
          { label: '기준가 복원', value: '경계 직전 1분에 수집한 정상 호가가 있으면 그 표본을 우선합니다. 없으면 같은 1분 구간의 원본 계약 체결봉 종가와 당시 환율 종가로 복원하고 이를 종목별 안내에 표시합니다. 둘 중 하나라도 확보하지 못하면 등락을 비웁니다.' },
        ],
      },
      {
        title: '코스피 추정',
        facts: [
          { label: '기초자료', value: '코스피와 코스피200의 기준 종가는 한국거래소 통계정보에서 가져옵니다.' },
          { label: '산식', value: 'Hyperliquid에서 trade.xyz가 운영하는 KR200 계약의 마크 가격(계약 평가 기준가)에 같은 거래일의 코스피 종가 ÷ 코스피200 종가 비율을 곱합니다.' },
          { label: '표시값', value: '오르네가 계산한 지수 추정값을 포인트(pt) 단위로 표시합니다. 두 지수의 구성과 움직임은 다르며, 기준 종가가 바뀌면 같은 KR200 가격에서도 결과가 달라집니다. 한국거래소의 공식 코스피 지수와 차이가 날 수 있습니다.' },
          { label: '마감 대비', value: '가장 최근에 끝난 한국 정규장 마감(평소 한국시간 15시 30분) 직전 1분 동안 마지막으로 수신한 공개 추정값과 비교합니다. 소수점 둘째 자리까지 표시한 두 추정값으로 등락률을 계산합니다. 해당 표본이 없으면 등락률을 비웁니다.' },
          { label: '시각과 결측', value: 'KR200 원천에 시각이 없으면 서버가 받은 시각을 사용합니다. 유효한 기준 종가 쌍이나 최근 마크 가격을 확보할 수 없으면 현재 추정값을 비웁니다.' },
        ],
        sources: [
          { label: '한국거래소 통계정보', href: 'https://openapi.krx.co.kr/' },
          { label: 'KRX Open API 이용약관', href: 'https://openapi.krx.co.kr/contents/OPP/INFO/OPPINFO002.jsp' },
          { label: 'trade.xyz 파생상품 안내', href: 'https://docs.trade.xyz/' },
          { label: 'Hyperliquid 시세 명세', href: 'https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions' },
        ],
      },
      {
        title: '마켓 홈의 USD/KRW',
        facts: [
          { label: '표시 환율', value: 'Exchangerate.dev에서 제공하는 미국 달러 1달러당 원화 시장 참고환율입니다. 시세는 15분 지연되며, 마켓 홈을 보고 있는 동안 15분 간격으로 확인합니다.' },
          { label: '등락률', value: '해당 시세를 직전 뉴욕 마감(평일 오후 5시) 직전 1분 안에 관측한 같은 원천의 환율과 비교합니다. 주말에 보이는 금요일 시세는 목요일 마감과 비교합니다. 비교할 마감값이 없으면 환율만 표시합니다.' },
          { label: '주말과 결측', value: '주말에는 마지막 시장 관측 시각을 한국시간으로 표시합니다. 제공처가 값을 보내지 않거나 오래된 값으로 표시하면 화면에는 대시(—)가 표시됩니다.' },
          { label: '사용 범위', value: '이 환율은 마켓 홈의 USD/KRW에 사용합니다. 모의 주문·환전은 각 거래의 견적을 따릅니다.' },
        ],
        sources: [
          { label: 'Rates by Exchangerate.dev', href: 'https://exchangerate.dev' },
          { label: 'Exchangerate.dev 이용조건', href: 'https://exchangerate.dev/terms' },
        ],
      },
      {
        title: 'ECB 일별 기준환율',
        facts: [
          { label: 'USD/KRW', value: '유럽중앙은행(ECB)이 같은 관측일에 발표한 유로당 원화 금액을 유로당 달러 금액으로 나눕니다. 오르네가 계산한 1달러당 원화 금액이며, 종목 추정가에 사용하는 실시간 테더 환율과 별도로 표시합니다.' },
          { label: '갱신과 비교', value: 'ECB는 통상 영업일에 하루 한 번 기준환율을 공표합니다. 화면의 날짜는 관측일이며 등락은 직전 저장 관측일 대비입니다. 주말·휴일에는 이전 영업일 수치가 남을 수 있습니다.' },
        ],
        paragraphs: ['ECB 원자료는 아래에서 무료로 확인할 수 있습니다. ECB는 기준환율을 정보 제공용으로 공표하며 실제 거래에 사용하지 말 것을 강력히 권고합니다. 오르네는 ECB의 제휴 또는 보증을 받지 않습니다.'],
        sources: [
          { label: 'ECB 유로 외환 기준환율', href: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html' },
          { label: 'ECB 자료 이용조건', href: 'https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html' },
        ],
      },
      {
        title: '경제통계의 출처와 단위',
        facts: [
          { label: '미국 물가와 고용', value: '소비자물가(CPI)·실업률 원자료는 미국 노동통계국(BLS), 개인소비지출(PCE) 물가지수 원자료는 미국 경제분석국(BEA)의 NIPA 표 2.8.4입니다. 전년 동월 대비 물가 상승률은 오르네가 같은 지수의 12개월 전 값과 비교해 계산합니다. 근원 지수는 식품과 에너지를 제외합니다.' },
          { label: '금리', value: '미국 국채 만기별 수익률은 미국 재무부의 일별 수익률 곡선, 실효 연방기금금리(EFFR)와 담보부 익일물 금리(SOFR)는 뉴욕 연방준비은행, 한국 기준금리는 한국은행 경제통계시스템(ECOS)의 관측값을 기준으로 합니다.' },
          { label: '기준일과 변화량', value: '통계에는 지표별로 공개할 수 있는 관측값만 표시합니다. 관측 기간, 발표일, 오르네가 수집한 시각은 다를 수 있고 발표기관의 정정에 따라 수치가 바뀔 수 있습니다. 비율의 차이는 퍼센트포인트(%p) 또는 베이시스포인트(bp)로 표시하며 1bp는 0.01%p입니다.' },
        ],
        sources: [
          { label: 'BLS 소비자물가', href: 'https://www.bls.gov/cpi/' },
          { label: 'BLS 고용 통계', href: 'https://www.bls.gov/CPS/' },
          { label: 'BEA 개인소비지출 물가지수', href: 'https://www.bea.gov/data/personal-consumption-expenditures-price-index' },
          { label: '미국 재무부 일별 국채 수익률', href: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve' },
          { label: '뉴욕 연방준비은행 기준금리 자료', href: 'https://www.newyorkfed.org/markets/reference-rates' },
          { label: '한국은행 기준금리', href: 'https://www.bok.or.kr/portal/singl/baseRate/list.do?menuNo=200656' },
        ],
      },
      {
        title: '뉴스와 공시',
        facts: [
          { label: '국내 공시', value: '금융감독원 전자공시시스템(DART)에서 가져옵니다.' },
          { label: '미국 공시', value: '미국 증권거래위원회(SEC)의 EDGAR에서 가져옵니다.' },
          { label: '연준 발표', value: '미국 연방준비제도이사회에서 가져옵니다.' },
          { label: '제목', value: '오르네가 짧게 다듬었습니다. 정확한 내용은 원문에서 확인해 주세요.' },
        ],
        paragraphs: ['오르네는 세 기관의 제휴나 보증을 받지 않습니다.'],
        sources: [
          { label: '금융감독원 전자공시시스템(DART)', href: 'https://dart.fss.or.kr/' },
          { label: 'SEC EDGAR', href: 'https://www.sec.gov/edgar' },
          { label: '미국 연방준비제도이사회 보도자료', href: 'https://www.federalreserve.gov/newsevents/pressreleases.htm' },
        ],
      },
      {
        title: '차트와 모의체결',
        facts: [
          { label: '가격봉', value: '각 구간에 저장한 추정가 표본의 첫값·최댓값·최솟값·마지막 값을 시가·고가·저가·종가로 표시합니다. 표본 사이에 발생한 모든 가격 변화를 담지는 않습니다. 수집된 표본이 없는 구간은 비워 둡니다.' },
          { label: '차트 시간', value: '화면은 한국 표준시(KST)로 표시합니다. 집계 경계는 UTC 기준 월요일, 매월 1일, 매년 1월 1일입니다. 주·월·년봉에는 해당 기간에 수집한 값만 들어갑니다. 환산 120분봉은 제공하지 않습니다.' },
          { label: '거래량', value: '가격봉 아래의 거래량은 가격 산출에 사용한 거래소에서 같은 시간대에 체결된 원본 선물 계약의 수량입니다. 기초 주식의 거래량이나 원화·달러 거래대금과 단위가 다릅니다. 원천 수량이 없는 구간은 비워 둡니다.' },
          { label: '지연 표시', value: '호가나 환율 수신이 늦으면 화면에 마지막으로 확인한 가격이 남을 수 있습니다. 같은 시점의 비교값을 확인할 수 있을 때만 등락을 함께 표시합니다. 이 가격을 새 차트 표본이나 주문 체결가로 쓰지 않습니다.' },
          { label: '모의 주문 가격', value: '개인 모의매매와 Arena에서 매수 주문은 최신 매도 호가, 매도 주문은 최신 매수 호가를 기준으로 평가합니다. 지정가격, 호가 잔량, 환산율과 수수료에 따라 체결 수량이나 최종 손익이 달라질 수 있습니다.' },
        ],
      },
    ],
  },

}
