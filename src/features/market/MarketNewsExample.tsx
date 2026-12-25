import { useState, type ReactNode } from 'react'
import { MarketNews } from './MarketNews'
import { markExamples } from './filing-example'
import { readNews } from './market-news'

/*
 * DEVELOPMENT ONLY, until the server has news. ?news=off hides it.
 * Real titles come from news-sample.local/news-sample.json beside this file, which git ignores; without it, fixed lines stand in.
 */
const samples = import.meta.glob<unknown>('./news-sample.local/news-sample.json', { eager: true, import: 'default' })
const titles = ['삼성전자 공시 제목이 들어갑니다', 'SK하이닉스 공시 제목이 들어갑니다', '연방준비제도 발표 제목이 들어갑니다', '한미반도체 공시 제목이 들어갑니다. 제목이 길면 두 줄까지 보이고 그 뒤는 줄여서 보여 줍니다', 'NAVER 공시 제목이 들어갑니다', '현대자동차 공시 제목이 들어갑니다']
const assets = ['samsung-binance', 'skhynix', null, 'hanmi', 'naver', 'hyundai']
const fixed = () => readNews({ items: titles.map((title, index) => ({ id: `example-${index}`, kind: 'disclosure', source: { id: title.startsWith('연방') ? 'fed-press' : 'dart' }, title, publisher: '예시', url: 'https://example.com/', seenAt: new Date(Date.now() - (index * 19 + 1) * 3_600_000).toISOString(), assetId: assets[index] })) })
function lines() {
  const sample = Object.values(samples)[0]
  if (!sample) return fixed()
  try { return readNews(Array.isArray(sample) ? { items: sample } : sample) } catch { return fixed() }
}

export default function MarketNewsExample({ fold, children }: { fold?: ReactNode; children?: ReactNode }) {
  const [items] = useState(() => markExamples(lines()))
  return <MarketNews items={items} fold={fold}>{children}</MarketNews>
}
