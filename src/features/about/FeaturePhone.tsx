import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './feature-phone.css'

type Phase = 0 | 1 | 2 | 3
type Feature = 'practice' | 'arena' | 'market'
const titles = { practice: '모의매매', arena: 'Arena', market: '마켓' }

// One deterministic presentation timeline drives both the phone and its enlarged details.
const practicePrices = ['84,200', '84,200', '84,850', '83,920']
const practiceReturns = ['매수 전', '0원', '+6,500원', '−2,800원']
const arenaPeople = [
  { name: '차분한매수', kind: '친구', rates: [12.84, 12.84, 12.84, 13.24] },
  { name: 'Jev', kind: 'AI 봇', rates: [10.62, 10.62, 12.96, 13.86] },
  { name: '나', kind: '내 순위', rates: [8.32, 13.12, 13.12, 12.78] },
] as const
const marketItems = [
  { name: '삼성전자', price: '84,200원', change: '+1.45%', kind: '추정가', color: '#173ea1', symbol: 'S' },
  { name: 'SK하이닉스', price: '189,500원', change: '+2.34%', kind: '추정가', color: '#ba353b', symbol: 'SK' },
  { name: 'WTI 원유', price: '$74.28', change: '−0.82%', kind: '국제 유가', color: '#4b5966', symbol: '유' },
  { name: '미국 국채 10년', price: '4.24%', change: '+0.03%p', kind: '국채 수익률', color: '#527d97', symbol: '%' },
] as const

function Candles({ phase }: { phase: Phase }) {
  return <svg className="fp-chart" viewBox="0 0 240 170" aria-hidden="true">
    {[30, 75, 120, 165].map(y => <path key={y} d={`M0 ${y}H240`} stroke="#edf0f3" />)}
    {Array.from({ length: 24 }, (_, i) => {
      const y = 125 - i * 3 + Math.sin(i * .7) * 13 + (phase === 3 && i > 15 ? (i - 15) * 7 : 0)
      const color = (phase === 3 && i > 15) || i % 4 === 1 ? '#4389db' : '#e95b69'
      return <g key={i} className="fp-candle" style={{ opacity: i > 15 && phase < 2 ? .12 : 1 }} fill={color} stroke={color}><path d={`M${i * 10 + 4} ${y - 6}v28`} /><rect x={i * 10 + 1} y={y} width="6" height={9 + i % 4 * 3} /></g>
    })}
    <g className="fp-trade-marker" style={{ opacity: phase > 0 ? 1 : 0 }}><path d="M0 94H240" stroke="#527d97" strokeDasharray="3 3" /><circle cx="154" cy="94" r="4" fill="#285fba" /><rect x="113" y="116" width="82" height="23" rx="6" fill="#285fba" /><text x="154" y="132" textAnchor="middle" fill="white" fontSize="10">내 매수 시점</text></g>
  </svg>
}

function PracticePreview({ phase }: { phase: Phase }) {
  return <>
    <div className="fp-asset"><span className="fp-company">S</span><div><b>삼성전자</b><small>추정가</small></div></div>
    <strong className="fp-price">{practicePrices[phase]}<span>원</span></strong>
    <p className="fp-positive">내가 고른 종목, 내가 고른 타이밍</p>
    <Candles phase={phase} />
    <div className="fp-summary"><span>매수 수량</span><b>10주</b><span>매수 금액</span><b>842,000원</b></div>
    <div className="fp-buy" data-bought={phase > 0}>{phase === 0 ? '모의매수' : '10주 매수 완료'}</div>
    <p className="fp-footnote">내가 고른 타이밍을 기록하세요</p>
  </>
}

function RankRows({ phase, expanded = false }: { phase: Phase; expanded?: boolean }) {
  const sorted = [...arenaPeople].sort((a, b) => b.rates[phase] - a.rates[phase])
  return <div className={expanded ? 'fp-race-rows' : 'fp-phone-ranks'}>
    {arenaPeople.map(person => {
      const rank = sorted.indexOf(person)
      return <div className="fp-race-row" key={person.name} data-me={person.name === '나'} style={{ '--place': rank } as CSSProperties}>
        <span className="fp-place">{rank + 1}</span><span className="fp-avatar" data-bot={person.kind === 'AI 봇'}>{person.name.slice(0, 1)}</span>
        <div><b>{person.name}</b><small>{person.kind}</small></div><strong>+{person.rates[phase].toFixed(2)}%</strong>
      </div>
    })}
  </div>
}

function ArenaPreview({ phase }: { phase: Phase }) {
  return <>
    <div className="fp-arena-heading"><img src="/assets/icons/crown.svg" width="28" height="28" alt="" /><h3>이번 달 대회</h3><p>친구 · AI 봇 · 나</p></div>
    <div className="fp-standing"><span>내 수익률</span><strong>+{arenaPeople[2].rates[phase].toFixed(2)}%</strong></div>
    <div className="fp-list-label"><span>리더보드</span><span>수익률</span></div>
    <RankRows phase={phase} />
    <div className="fp-rank"><span>4</span><div><b>한주더</b><small>친구</small></div><strong>+7.91%</strong></div>
    <p className="fp-footnote">가상자금 1억원으로 같은 출발</p>
  </>
}

function MarketPreview({ phase }: { phase: Phase }) {
  return <>
    <div className="fp-market-heading"><h3>주요 종목</h3><span><i />추정가</span></div>
    {[
      ['삼성전자', '84,200원', '+1.45%'], ['SK하이닉스', '189,500원', '+2.34%'], ['SOXL', '$32.48', '+3.12%'], ['KORU', '$41.26', '+2.08%'],
    ].map(([name, price, rate], i) => <div className="fp-quote" data-selected={phase === i && i < 2} key={name}><b>{name}</b><div><strong>{price}</strong><small className="fp-positive">{rate}</small></div></div>)}
    <div className="fp-market-heading fp-market-subheading"><h3>시장 지표</h3></div>
    <div className="fp-indicators"><div data-selected={phase === 2}><span>WTI 원유</span><b>$74.28</b></div><div data-selected={phase === 3}><span>미국 국채 10년</span><b>4.24%</b></div></div>
    <div className="fp-calendar"><span>다가오는 일정</span><b>미국 기준금리 결정</b><small>목요일 03:00</small></div>
  </>
}

function EnlargedDetails({ feature, phase }: { feature: Feature; phase: Phase }) {
  const item = marketItems[phase]
  return <div className="fp-details" aria-hidden="true">
    {feature === 'practice' && <>
      <div className="fp-extract fp-extract-chart"><div className="fp-extract-title"><b>삼성전자</b><span>{phase < 2 ? '매수 타이밍' : '매수 이후'}</span></div><Candles phase={phase} /><div className="fp-chart-caption"><span>내 매수가</span><b>84,200원</b></div></div>
      <div className="fp-extract fp-extract-result"><span>{phase === 0 ? '내 판단을 기록하는 순간' : '10주 보유 · 평가손익'}</span><strong className={phase === 3 ? 'fp-negative' : phase === 2 ? 'fp-positive' : ''}>{practiceReturns[phase]}</strong><small>{phase === 0 ? '삼성전자 모의매수' : phase === 1 ? '매수한 뒤의 흐름을 확인하세요' : '매수금액 842,000원 기준'}</small></div>
    </>}
    {feature === 'arena' && <div className="fp-extract fp-extract-race"><div className="fp-extract-title"><b>이번 달 순위</b><img src="/assets/icons/crown.svg" width="21" height="21" alt="" /></div><RankRows phase={phase} expanded /><div className="fp-race-caption">{phase === 0 ? '친구와 AI, 같은 출발선' : phase < 3 ? '지금은 내가 한발 앞서는 중' : '다시 앞서가는 AI 봇'}</div></div>}
    {feature === 'market' && <>
      <div className="fp-extract fp-extract-market"><div className="fp-extract-title"><span className="fp-market-symbol" style={{ backgroundColor: item.color }}>{item.symbol}</span><span>{item.kind}</span></div><div key={item.name} className="fp-selected-value"><b>{item.name}</b><strong>{item.price}</strong><small className={phase === 2 ? 'fp-negative' : 'fp-positive'}>{item.change}</small></div><div className="fp-selection-track">{marketItems.map((entry, i) => <i key={entry.name} data-selected={phase === i} />)}</div></div>
      <div className="fp-extract fp-extract-calendar"><span>다가오는 일정</span><b>미국 기준금리 결정</b><small>목요일 03:00</small></div>
    </>}
  </div>
}

export function FeaturePhone({ feature, motion }: { feature: Feature; motion: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const elapsed = useRef(0) // Mobile scenes restart on entry; desktop preserves playback progress.
  const [running, setRunning] = useState(false)
  const [seen, setSeen] = useState(false)
  const [step, setStep] = useState(0)
  const phase: Phase = !motion ? 2 : step === 1 || step === 2 || step === 3 ? step : 0

  useEffect(() => {
    const node = root.current
    if (!node) return
    let visible = false
    const mobile = window.matchMedia('(max-width:767px)')
    const sync = () => setRunning(motion && visible && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return
      const nextVisible = entry.isIntersecting && entry.intersectionRatio >= (mobile.matches ? .1 : .25)
      if (mobile.matches && nextVisible && !visible) {
        elapsed.current = 0
        setStep(0)
      }
      visible = nextVisible
      if (mobile.matches) setSeen(visible)
      else if (visible) setSeen(true)
      sync()
    }, { threshold: [0, .1, .25] })
    observer.observe(node)
    document.addEventListener('visibilitychange', sync)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync) }
  }, [motion])

  useEffect(() => {
    if (!running) return
    const mobile = window.matchMedia('(max-width:767px)')
    const tick = mobile.matches ? 100 : 250
    const timer = window.setInterval(() => {
      elapsed.current += tick
      const firstChange = mobile.matches ? 500 : 4000
      const interval = mobile.matches ? 1200 : 3000
      setStep(elapsed.current < firstChange ? 0 : (1 + Math.floor((elapsed.current - firstChange) / interval)) % 4)
    }, tick)
    return () => window.clearInterval(timer)
  }, [running])

  return <div ref={root} className="fp-stage" data-running={running} data-seen={seen || !motion} data-feature={feature} data-phase={phase} role="img" aria-label={`${titles[feature]} 앱 사용 과정 미리보기`}>
    <div className="l2-phone"><div className="l2-phone-screen fp-screen" aria-hidden="true">
      <div className="l2-phone-status flex items-center justify-between"><span>21:00</span><span className="l2-island" /><span>● ▰</span></div>
      <div className="fp-app-header"><img src="/assets/brand/on-family/orne_symbol_color_1024.png" width="23" height="23" alt="" /><b>오르네</b></div>
      <div className="fp-tabs">{(['practice', 'arena', 'market'] as const).map(item => <span key={item} data-active={item === feature}>{titles[item]}</span>)}</div>
      <div className="fp-content">{feature === 'practice' ? <PracticePreview phase={phase} /> : feature === 'arena' ? <ArenaPreview phase={phase} /> : <MarketPreview phase={phase} />}</div>
      <div className="fp-home-bar" />
    </div></div>
    <EnlargedDetails feature={feature} phase={phase} />
  </div>
}
