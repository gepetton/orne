import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { MarketContext, type MarketQuoteStore } from '../../lib/market/state'
import { usePreferences } from '../../lib/preferences-context'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import type { BoardGroup, BoardGroups } from './board-groups'
import { useDayLine, type DayLinePoints } from './day-lines'
import { HomeAssetIcon } from './HomeAssetIcon'
import { LiveMarketQuote } from './LiveMarketQuote'
import { ServedQuote } from './MarketPanels'
import './market-board-cards.css'

const examples = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test'
/** Until the server has the day lines, the development server reads them asset by asset. */
function useExampleLine(id: string, wanted: boolean) {
  const [line, setLine] = useState<DayLinePoints>([])
  useEffect(() => {
    if (!examples || !wanted) return
    let left = false
    void import('./day-lines-example').then(module => module.default(id)).then(points => { if (!left) setLine(points) })
    return () => { left = true }
  }, [id, wanted])
  return line
}
/** The last 24 hours. It says nothing about the change beside it, which counts from another time, so it has no colour. */
function DayLine({ id, width, height, filled = false }: { id: string; width: number; height: number; filled?: boolean }) {
  const served = useDayLine(id)
  const example = useExampleLine(id, served.length === 0)
  const values = served.length ? served : example
  const known = values.flatMap((value, index) => value === null ? [] : [{ value, index }])
  const low = Math.min(...known.map(point => point.value)), span = Math.max(...known.map(point => point.value)) - low
  // The dot at the end of a small line needs room; a filled one runs to the edge of its card.
  const right = filled ? 0 : 4
  const at = known.map(({ value, index }) => ({ x: index / (values.length - 1) * (width - right), y: span ? height - 3 - (value - low) / span * (height - 6) : height / 2 }))
  const first = at[0], final = at.at(-1)
  if (!first || !final || at.length < 6) return <span className="market-day-line" style={{ width, height }} />
  const points = at.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return <svg className="market-day-line" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    {filled && <polygon points={`${first.x},${height} ${points} ${final.x},${height}`} />}
    <polyline points={points} />
    {!filled && <circle cx={final.x} cy={final.y} r="2" />}
  </svg>
}

/** The store each asset of a card reads. The Bitget stocks have their own, so a card cannot ask one store for all. */
type Stores = Map<string, MarketQuoteStore>
const CardStores = createContext<Stores>(new Map())
function AssetLinkBody({ asset, className, children }: { asset: MarketAssetIdentity; className: string; children: ReactNode }) {
  const { locale } = usePreferences()
  const stores = useContext(CardStores)
  const store = useContext(MarketContext)
  useEffect(() => {
    stores.set(asset.id, store)
    return () => { if (stores.get(asset.id) === store) stores.delete(asset.id) }
  }, [asset.id, store, stores])
  return <Link to={`/markets/${asset.id}`} className={className} data-market-card={asset.id} aria-label={`${asset.name[locale]} 상세 정보`}>{children}</Link>
}
function AssetLink(props: { asset: MarketAssetIdentity; className: string; children: ReactNode }) {
  const { locale } = usePreferences()
  return <ErrorBoundary message={`${props.asset.name[locale]} 시세를 표시할 수 없습니다.`}><ServedQuote id={props.asset.id}><AssetLinkBody {...props} /></ServedQuote></ErrorBoundary>
}
function Name({ asset }: { asset: MarketAssetIdentity }) {
  const { locale } = usePreferences()
  return <span className="market-board-name" title={asset.name[locale]}>{asset.name[locale]}{asset.id === 'openai-pre-ipo' && <small>IPO 예정</small>}</span>
}

const minuteMs = 60_000
/** Reads every change of a card at one moment, again after `everyMs`. Nothing is said about a card until most of its prices are in. */
function useMoves(ids: string, stores: Stores, everyMs: number, onRead: (moves: { id: string; change: number }[]) => boolean) {
  const read = useRef(onRead)
  useEffect(() => { read.current = onRead })
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const all = ids.split(',')
    const next = () => {
      const moves = all.flatMap(id => {
        const quote = stores.get(id)?.get(id)
        // As printed: a change that rounds to 0.00% has no direction.
        const change = Math.round(Number.parseFloat((quote?.displayChange === undefined ? quote?.percent : quote.displayChange) ?? '') * 100) / 100
        return quote && quote.value !== null && Number.isFinite(change) ? [{ id, change }] : []
      })
      timer = setTimeout(next, moves.length >= all.length * .8 && read.current(moves) ? everyMs : 1000)
    }
    timer = setTimeout(next, 600)
    return () => clearTimeout(timer)
  }, [ids, stores, everyMs])
}
/** The asset that moved most. It changes at most once a minute, and never under the pointer or the keyboard. */
function useMover(assets: MarketAssetIdentity[], stores: Stores, card: RefObject<HTMLElement | null>) {
  const [id, setId] = useState<string>()
  useMoves(assets.map(asset => asset.id).join(','), stores, minuteMs, moves => {
    if (id && card.current?.matches(':hover, :focus-within')) return false
    const most = moves.reduce((top, move) => Math.abs(move.change) > Math.abs(top.change) ? move : top)
    setId(most.change ? most.id : undefined)
    return true
  })
  return assets.find(asset => asset.id === id)
}

type Part = { id: BoardGroup; assets: MarketAssetIdentity[] }
const titles: Record<BoardGroup, { ko: string; en: string }> = {
  domestic: { ko: '국내주식', en: 'Korean stocks' }, overseas: { ko: '해외주식', en: 'US stocks' }, etf: { ko: 'ETF', en: 'ETFs' },
  commodities: { ko: '원자재', en: 'Commodities' }, crypto: { ko: '가상자산', en: 'Crypto' },
}
function Card({ id, children, card }: { id: BoardGroup; children: ReactNode; card?: RefObject<HTMLElement | null> }) {
  return <section ref={card} className="market-board-card" aria-labelledby={`market-board-${id}`} data-home-section={id}>{children}</section>
}
/** A list under the asset that moved most, which then leaves the list. Until that is known the first asset stands there. */
function ListCard({ id, assets, columns = 1 }: Part & { columns?: 1 | 2 }) {
  const { locale } = usePreferences()
  const [stores] = useState<Stores>(() => new Map())
  const card = useRef<HTMLElement>(null)
  const mover = useMover(assets, stores, card)
  const lead = mover ?? assets[0]
  if (!lead) return null
  return <CardStores value={stores}><Card id={id} card={card}>
    <div className="market-lead">
      <h2 id={`market-board-${id}`}>{titles[id][locale]}{mover && <small>{locale === 'ko' ? '변동 1위' : 'Biggest move'}</small>}</h2>
      <AssetLink key={lead.id} asset={lead} className="market-lead-link">
        <span className="market-lead-name"><HomeAssetIcon symbol={lead.icon} size={24} /><Name asset={lead} /></span>
        <LiveMarketQuote id={lead.id} compact />
        <DayLine id={lead.id} width={150} height={56} filled />
      </AssetLink>
    </div>
    <ul className="market-board-rows" data-columns={columns}>{assets.filter(asset => asset !== lead).map(asset => <li key={asset.id}><AssetLink asset={asset} className="market-board-row">
      <HomeAssetIcon symbol={asset.icon} size={24} /><Name asset={asset} /><DayLine id={asset.id} width={48} height={20} /><LiveMarketQuote id={asset.id} compact />
    </AssetLink></li>)}</ul>
  </Card></CardStores>
}
function Counts({ assets, stores }: { assets: MarketAssetIdentity[]; stores: Stores }) {
  const { locale } = usePreferences()
  const [counts, setCounts] = useState<string>()
  useMoves(assets.map(asset => asset.id).join(','), stores, 5000, moves => {
    setCounts(`${moves.filter(move => move.change > 0).length},${moves.filter(move => move.change < 0).length}`)
    return true
  })
  if (!counts) return null
  const [up, down] = counts.split(',')
  return <span className="numerals"><span>{locale === 'ko' ? '상승' : 'Up'} <b>{up}</b></span><span>{locale === 'ko' ? '하락' : 'Down'} <b>{down}</b></span></span>
}
/** Short names and few of them: two lines each, side by side. */
function CellCard({ id, assets, across }: Part & { across: 2 | 3 | 4 }) {
  const { locale } = usePreferences()
  const [stores] = useState<Stores>(() => new Map())
  return <CardStores value={stores}><Card id={id}>
    <header className="market-board-heading"><h2 id={`market-board-${id}`}>{titles[id][locale]}</h2><Counts assets={assets} stores={stores} /></header>
    <ul className="market-board-cells" data-across={across}>{assets.map(asset => <li key={asset.id}><AssetLink asset={asset} className="market-board-cell">
      <span className="market-board-cell-name"><HomeAssetIcon symbol={asset.icon} size={24} /><Name asset={asset} /></span><DayLine id={asset.id} width={48} height={18} /><LiveMarketQuote id={asset.id} compact />
    </AssetLink></li>)}</ul>
  </Card></CardStores>
}

/** Every row of cards ends on one line, with 7 or 14 domestic stocks. */
export function MarketBoardCards({ groups, columns }: { groups: BoardGroups; columns: 2 | 3 }) {
  const own = <ListCard id="domestic" assets={groups.domestic} />, abroad = <ListCard id="overseas" assets={groups.overseas} />
  const funds = (rows: 1 | 2 = 1) => <ListCard id="etf" assets={groups.etf} columns={rows} />
  const materials = (across: 2 | 3) => <CellCard id="commodities" assets={groups.commodities} across={across} />
  const coins = (across: 2 | 4) => <CellCard id="crypto" assets={groups.crypto} across={across} />
  const grid = (...cards: ReactNode[]) => <div className="market-board-grid">{cards.map((card, index) => <div key={index}>{card}</div>)}</div>
  if (groups.domestic.length > 10) return columns === 3
    ? grid(own, <>{abroad}{materials(2)}</>, <>{funds()}{coins(2)}</>)
    : <>{grid(own, <>{abroad}{materials(2)}</>)}{funds(2)}{coins(4)}</>
  return columns === 3
    ? <>{grid(own, abroad, funds())}{grid(materials(3), coins(2))}</>
    : <>{grid(own, abroad)}{grid(funds(), <>{materials(2)}{coins(2)}</>)}</>
}
