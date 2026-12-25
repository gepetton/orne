import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { MarketAssetIdentity } from '../../lib/detail-assets'
import { liveChange } from '../../lib/market/api'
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
/** The development server reads the lines the server's answer leaves out, asset by asset. */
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
/** The colour of the change as LiveMarketQuote prints it. A price that moves draws the line anew only when that turns. */
function useDirectionInk(id: string) {
  const store = useContext(MarketContext)
  const subscribe = useCallback((listener: () => void) => store.subscribe(id, listener), [store, id])
  return useSyncExternalStore(subscribe, () => {
    const quote = store.get(id)
    const change = quote.displayChange === undefined ? quote.percent : quote.displayChange
    const sign = quote.value === null || quote.neutral || change === null ? '' : liveChange(change)[0]
    return sign === '+' ? 'text-market-up' : sign === '-' ? 'text-market-down' : 'text-muted'
  })
}
/** The last 24 hours. The change beside it may count from another time; the line takes its colour, so the two never disagree. */
function DayLine({ id, width, height, filled = false, className = '' }: { id: string; width: number; height: number; filled?: boolean; className?: string }) {
  const ink = useDirectionInk(id)
  const served = useDayLine(id)
  const example = useExampleLine(id, served?.length === 0)
  const values = served?.length ? served : example
  const known = values.flatMap((value, index) => value === null ? [] : [{ value, index }])
  const low = Math.min(...known.map(point => point.value)), span = Math.max(...known.map(point => point.value)) - low
  // The dot at the end of a small line needs room; a filled one runs to the edge of its card.
  const right = filled ? 0 : 4
  const at = known.map(({ value, index }) => ({ x: index / (values.length - 1) * (width - right), y: span ? height - 3 - (value - low) / span * (height - 6) : height / 2 }))
  const first = at[0], final = at.at(-1)
  if (!first || !final || at.length < 6) return <span className={`flex-none ${className}`} style={{ width, height }} />
  const points = at.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return <svg className={`flex-none fill-none stroke-current stroke-[1.5] [stroke-linecap:round] [stroke-linejoin:round] ${ink} ${className}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    {filled && <polygon className="fill-current/12 stroke-none" points={`${first.x},${height} ${points} ${final.x},${height}`} />}
    <polyline points={points} />
    {!filled && <circle className="fill-current stroke-none" cx={final.x} cy={final.y} r="2" />}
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
function Name({ asset, weight = 'font-medium' }: { asset: MarketAssetIdentity; weight?: string }) {
  const { locale } = usePreferences()
  return <span className={`market-board-name min-w-0 truncate text-[14px]/5 ${weight}`} title={asset.name[locale]}>{asset.name[locale]}{asset.id === 'openai-pre-ipo' && <small className="ml-[5px] text-[13px] font-normal text-muted">IPO 예정</small>}</span>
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

const title = 'text-[14px]/5 font-bold tracking-[-.01em]'
type Part = { id: BoardGroup; assets: MarketAssetIdentity[] }
const titles: Record<BoardGroup, { ko: string; en: string }> = {
  domestic: { ko: '국내주식', en: 'Korean stocks' }, overseas: { ko: '해외주식', en: 'US stocks' }, etf: { ko: 'ETF', en: 'ETFs' },
  commodities: { ko: '원자재', en: 'Commodities' }, crypto: { ko: '가상자산', en: 'Crypto' },
}
function Card({ id, children, card }: { id: BoardGroup; children: ReactNode; card?: RefObject<HTMLElement | null> }) {
  return <section ref={card} className="flex min-w-0 flex-col overflow-hidden rounded-[14px] bg-(--board-panel) outline-1 -outline-offset-1 outline-(--card-edge)" aria-labelledby={`market-board-${id}`} data-home-section={id}>{children}</section>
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
    <div className="market-lead relative flex-none bg-(--card-head) [--ob-text-muted:var(--card-head-soft)]">
      {/* The heading lies over the link. */}
      <h2 id={`market-board-${id}`} className={`pointer-events-none absolute top-2 left-3.5 z-1 ${title}`}>{titles[id][locale]}{mover && <small className="ml-1 text-[13px] font-normal text-muted">{locale === 'ko' ? '변동 1위' : 'Biggest move'}</small>}</h2>
      <AssetLink key={lead.id} asset={lead} className="market-lead-link relative grid h-[88px] content-start px-3.5 pt-[29px] hover:bg-foreground/5">
        <span className="flex min-w-0 items-center gap-2 leading-6"><HomeAssetIcon symbol={lead.icon} size={24} /><Name asset={lead} weight="font-semibold" /></span>
        <LiveMarketQuote id={lead.id} compact />
        <DayLine id={lead.id} width={150} height={56} filled className="absolute right-0 bottom-0" />
      </AssetLink>
    </div>
    {/* The rows of a shorter list open up to reach the end of the card beside it. */}
    <ul className={`grid flex-1 auto-rows-[minmax(var(--card-row),1fr)] py-1 ${columns === 2 ? 'grid-cols-2' : ''}`}>{assets.filter(asset => asset !== lead).map(asset => <li key={asset.id} className="grid min-w-0"><AssetLink asset={asset} className="market-board-row grid grid-cols-[24px_minmax(0,1fr)_48px_minmax(82px,auto)_minmax(52px,auto)] items-center gap-x-2 px-3.5 hover:bg-(--board-hover)">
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
  return <span className="numerals flex gap-2.5 text-[13px]/5 text-muted"><span>{locale === 'ko' ? '상승' : 'Up'} <b className="font-semibold text-foreground">{up}</b></span><span>{locale === 'ko' ? '하락' : 'Down'} <b className="font-semibold text-foreground">{down}</b></span></span>
}
const cellColumns = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' }
/** Short names and few of them: two lines each, side by side. */
function CellCard({ id, assets, across }: Part & { across: 2 | 3 | 4 }) {
  const { locale } = usePreferences()
  const [stores] = useState<Stores>(() => new Map())
  return <CardStores value={stores}><Card id={id}>
    <header className="flex h-[38px] flex-none items-center justify-between bg-(--card-head) px-3.5 [--ob-text-muted:var(--card-head-soft)]"><h2 id={`market-board-${id}`} className={title}>{titles[id][locale]}</h2><Counts assets={assets} stores={stores} /></header>
    {/* The change stands over the line, the price under the name. */}
    <ul className={`grid flex-1 auto-rows-[minmax(48px,1fr)] gap-px bg-(--card-line) ${cellColumns[across]}`}>{assets.map(asset => <li key={asset.id} className="grid min-w-0 bg-(--board-panel)"><AssetLink asset={asset} className="market-board-cell grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[20px_20px] content-center items-center px-3.5 py-[3px] hover:bg-(--board-hover)">
      <span className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5"><HomeAssetIcon symbol={asset.icon} size={24} /><Name asset={asset} /></span><DayLine id={asset.id} width={48} height={18} className="col-start-2 row-start-2 justify-self-end" /><LiveMarketQuote id={asset.id} compact />
    </AssetLink></li>)}</ul>
  </Card></CardStores>
}

/** Every row of cards ends on one line, with 7 or 14 domestic stocks. */
export function MarketBoardCards({ groups, columns }: { groups: BoardGroups; columns: 2 | 3 }) {
  const own = <ListCard id="domestic" assets={groups.domestic} />, abroad = <ListCard id="overseas" assets={groups.overseas} />
  const funds = (rows: 1 | 2 = 1) => <ListCard id="etf" assets={groups.etf} columns={rows} />
  const materials = (across: 2 | 3) => <CellCard id="commodities" assets={groups.commodities} across={across} />
  const coins = (across: 2 | 4) => <CellCard id="crypto" assets={groups.crypto} across={across} />
  // On three columns the first of two cards takes two.
  const grid = (...cards: ReactNode[]) => <div className={`grid gap-3 ${columns === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{cards.map((card, index) => <div key={index} className={`grid min-w-0 gap-3 ${columns === 3 && cards.length === 2 && index === 0 ? 'col-span-2' : ''}`}>{card}</div>)}</div>
  if (groups.domestic.length > 10) return columns === 3
    ? grid(own, <>{abroad}{materials(2)}</>, <>{funds()}{coins(2)}</>)
    : <>{grid(own, <>{abroad}{materials(2)}</>)}{funds(2)}{coins(4)}</>
  return columns === 3
    ? <>{grid(own, abroad, funds())}{grid(materials(3), coins(2))}</>
    : <>{grid(own, abroad)}{grid(funds(), <>{materials(2)}{coins(2)}</>)}</>
}
