/* DEVELOPMENT ONLY: answers like the server from news-sample.local/news-sample.json, which git ignores, after two made-up articles from abroad. */
const files = import.meta.glob<unknown>('./news-sample.local/news-sample.json', { eager: true, import: 'default' })
type Line = { id: string; kind: string; assetIds?: string[] }
const madeAt = '2026-12-26T00:00:00Z', model = 'sample'
// One article and one filing with a summary by a model. The filing takes the id of the one filing-sample.json has the text of.
const summarised: Record<string, object> = {
  'fda7773e-4c20-592e-8a27-3f434fb5382a': { aiSummary: { model, madeAt, lines: ['트럼프 미국 대통령이 이란에 강경한 경고를 이어가고 있습니다.', '이란은 공습이 다시 시작되면 역내 에너지 공급이 수년간 멈출 수 있다고 맞섰습니다.'] } },
  'b4a6b610-6bd4-59ac-a13a-dc1d3b8d20e5': { id: '527e700a-3394-595f-a4fc-856dedf76018', hasBody: true, aiSummary: { model, madeAt, lines: ['SK하이닉스가 AI와 반도체 펀드에 13.4조원(100억 달러)을 출자하기로 했습니다.', '출자 기간은 2027년 1월부터 12월까지이고 현금을 분기마다 나누어 냅니다.', '금액과 기간은 투자 진행과 경영환경에 따라 바뀔 수 있습니다.'] } },
}
const abroad = { kind: 'news', source: { id: 'gdelt-en' }, publishedOn: '2026-12-26', publishedAt: null, seenAt: '2026-12-25T17:00:00Z', topic: null, summary: null, aiSummary: null, hasBody: false, highlights: [], titleTranslation: { model, madeAt } }
const articles = [
  { ...abroad, id: '0d6f1c1e-6a52-4f0e-9a51-3b1f6c1f7a10', title: '테슬라, 캘리포니아에 무인 차량 시험 허가 신청', originalTitle: 'Tesla Files for California Permit to Test Driverless Vehicles', publisher: 'Example Times', url: 'https://example.com/tesla', assetId: 'tsla', assetIds: ['tsla'] },
  { ...abroad, id: '0d6f1c1e-6a52-4f0e-9a51-3b1f6c1f7a11', title: '엔비디아, 데이터센터용 새 칩의 출하 일정과 전력 효율 개선 계획 공개', originalTitle: 'Nvidia Details Shipping Schedule and Power Efficiency Plans for Its New Data Center Chip', publisher: 'Example Technology', url: 'https://example.com/nvidia', assetId: 'nvda', assetIds: ['nvda'] },
]
const lines: Line[] = [...articles, ...((Object.values(files)[0] as { items: Line[] } | undefined)?.items ?? []).map(line => ({ ...line, ...summarised[line.id] }))]

export function sampleReply(query: URLSearchParams) {
  const kind = query.get('kind'), assetId = query.get('assetId'), limit = Number(query.get('limit'))
  const asked = lines.filter(line => (!kind || line.kind === kind) && (!assetId || line.assetIds?.includes(assetId)))
  const from = asked.findIndex(line => line.id === query.get('before')) + 1, items = asked.slice(from, from + limit)
  return { items, nextBefore: asked.length > from + limit ? items.at(-1)?.id : null }
}
