import Decimal from 'decimal.js'
import { usePortfolioVisibility } from '../../lib/arena/use-portfolio-visibility'
import { ShareActions } from '../market/AssetShareActions'
import { arenaRankSnapshot } from '../../lib/asset-share'
import { accountEquity, haltedLegs, sameCash, type AccountValuation } from '../../lib/arena/live-equity'
import { useLivePrices } from '../../lib/trading/use-live-prices'
import { haltedRankNote, haltedSettlementNote, haltedTotalNote } from '../../lib/trading/halt'
import { amountLabel, useBuyingPower } from '../../lib/arena/use-buying-power'
import { PendingArenaFx } from './PendingArenaFx'
import { ReadError } from '../../shared/trading/TradingPageControl'
import { useMemo, useState } from 'react'
import { usePhoneLayout } from '../../shared/trading/use-mobile-market'
import { TradingSkeleton } from '../../shared/trading/TradingSkeleton'
import { ArenaListPollContext, arenaListPollMs, useArenaNotices } from '../../lib/arena/arena-notices'
import { ArenaSpotWorkspace } from './ArenaSpotWorkspace'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { accountPath, competitionHref, competitionPath, tradeHref, arenaPercent, arenaNumber, type Board, type Account, type Competition } from '../../lib/arena/api'
import { useArenaRead, useCompetition } from '../../lib/arena/use-arena'
import { ArenaAdmission } from './ArenaAdmission'
import { PortfolioVisibility } from './PortfolioVisibility'
import '../../shared/ui/feature-layout.css'
import './arena-page.css'
import './arena-trading-page.css'

function fittedMetricSize(label: string, maximum: number) {
  // Reserve a full em for each Korean glyph, and proportional space for numbers and punctuation.
  const ems = Array.from(label).reduce((width, char) => width + (char.charCodeAt(0) > 127 ? 1 : 0.67), 0)
  return `min(${maximum}px, calc(100cqi / ${Math.ceil(ems)}))`
}

function accountReturn(equity: string | null, account: Account) {
  const initial = account.initialCapital
  if (equity === null || account.currency !== 'KRW' || !initial || !/^\d+(\.\d+)?$/.test(initial)) return null
  const capital = new Decimal(initial)
  return capital.gt(0) ? new Decimal(equity).minus(capital).mul(100).div(capital).toFixed(18, Decimal.ROUND_HALF_EVEN) : null
}

export function ArenaTradingPage({ signedIn }: { signedIn: boolean }) {
  const [params] = useSearchParams()
  const id = params.get('contest')
  const query = useCompetition(id)
  if (!signedIn) return <Navigate replace to="/login" state={{ returnTo: id ? tradeHref(id) : '/competitions/trade' }} />
  return <div className="feature-page trading-terminal-page arena-trading-page w-full">
    <h1 className="sr-only">Arena 거래</h1>
    {query.competition
      ? <ArenaAccount key={`${query.competition.id}:${query.memberId}`} competition={query.competition} />
      : <><ArenaHomeLink />{query.loading ? <TradingSkeleton label="대회 거래 준비" />
        : query.error ? <ReadError message={query.error} onRetry={query.reload} />
        : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>현재 공개된 월간 대회가 없어요.</h2></div>}</>}
  </div>
}
function ArenaHomeLink({ id }: { id?: string }) {
  return <Link className="feature-button arena-home-link whitespace-nowrap" to={id ? competitionHref(id) : '/competitions?view=leaderboard'}>Arena 메인</Link>
}
function ArenaAccount({ competition: c }: { competition: Competition }) {
  const [revision, setRevision] = useState(0)
  const [params] = useSearchParams()
  // An open instrument on a phone has its own back button.
  const instrumentOpen = usePhoneLayout() && params.has('market')
  const refresh = () => setRevision(v => v + 1)
  const query = useArenaRead<Account | null>(accountPath(c.id), true, revision, true, 15000)
  // Participants hear their fills and conversions; each notice (and reconnection)
  // rereads the REST pages, and the order and holding lists poll less often meanwhile.
  const notices = useArenaNotices(query.data ? c.id : null, setRevision)
  const listPoll = arenaListPollMs(notices.live)
  const visibility = usePortfolioVisibility(query.data ? c.id : null)
  const funds = useBuyingPower(query.data ? c.id : null, revision)
  const standings = useArenaRead<Board>(query.data ? `/me${competitionPath(c.id)}/leaderboard?limit=1` : null, true, revision, false, c.status === 'running' ? 60000 : 0)
  const valuation = useArenaRead<AccountValuation>(query.data && c.status === 'running' ? `/me${competitionPath(c.id)}/net-liquidation` : null, true, revision, true, 15000)
  const read = !valuation.failed && valuation.data?.competitionId === c.id && valuation.data.reportingCurrency === 'KRW' ? valuation.data : undefined
  const [lastValued, setLastValued] = useState<AccountValuation>()
  if (read?.valuation.status === 'available' && read !== lastValued) setLastValued(read)
  // The server cannot value the account while one of its quotes is late. Until cash moves, the last quantities still hold.
  const usable = c.status === 'running' && lastValued?.competitionId === c.id && query.data && sameCash(lastValued, query.data.balances) ? lastValued : undefined
  const snapshot = read?.valuation.status === 'available' ? read : usable ?? read
  const halted = useMemo(() => haltedLegs(snapshot), [snapshot])
  if (!query.data || !query.memberId) return <><ArenaHomeLink id={c.id} />
    {query.loading ? <TradingSkeleton label="대회 거래 준비" />
      : query.error ? <ReadError message={query.error} onRetry={query.reload} />
      : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>이 대회에 아직 참가하지 않았어요.</h2><p>닉네임 공개에 동의하고 직접 참가해 주세요.</p><ArenaAdmission competition={c} signedIn account={query} /><button className="feature-text-link" onClick={query.reload}>계좌 다시 확인</button></div>}
  </>
  const account = query.data
  // A reread keeps the ticket usable on the last confirmed account; a failed read closes it until one succeeds.
  const tradingAccount = { ...account, tradingEnabled: account.tradingEnabled && !query.failed }
  const board = standings.data
  const mine = board?.mine?.participantId === account.participantId ? board.mine : null
  const valued = mine?.valuationStatus === 'available' && board?.status !== 'pending_settlement'
  const settled = c.status === 'finished'
  const finalResult = settled && valued && mine.equityKrw != null && mine.returnPercent != null ? mine : null
  const rank = valued && board?.status === 'available' ? mine.rank : null
  const evaluatedAt = board?.evaluatedAt
  const rankLabel = rank != null ? `${rank}위` : mine ? '평가 대기' : '—'
  const metrics = { snapshot, account, serverEquity: finalResult ? finalResult.equityKrw : funds.equityKrw, serverLabel: funds.equityLabel, finalPercent: finalResult?.returnPercent ?? null }
  const share = <section className="arena-rank-share grid items-center [justify-content:start]" aria-labelledby="arena-rank-share-title">
    <h3 id="arena-rank-share-title">공유하기</h3>
    <ShareActions capture={rank != null && evaluatedAt ? () => arenaRankSnapshot(c.id, c.name, rank, evaluatedAt) : null} copyLabel="순위 문구 복사" />
  </section>
  const notes = (className: string) => <>
    {halted.size > 0 && <p className={className}>{haltedTotalNote}</p>}
    {board?.pendingReason === 'MARKET_HALTED' ? <p className={className} role="status">{haltedSettlementNote}</p>
      : board?.haltedQuoteAt && <p className={className}>{haltedRankNote}</p>}
    {standings.error && <ReadError message={standings.error} onRetry={standings.reload} />}
  </>
  // The phone home starts with the same account card as practice, holding the contest's figures.
  const phoneCard = <section className="mobile-account-card" aria-labelledby="arena-account-title">
    <h2 id="arena-account-title">내 성과</h2>
    <PhoneEquity {...metrics} />
    {notes('mobile-account-note')}
    <dl className="mobile-account-facts">
      <div><dt>내 순위</dt><dd>{rankLabel}</dd></div>
      <div><dt>주문 가능 금액</dt><dd>{funds.buyingPowerLabel}</dd></div>
    </dl>
    {share}
  </section>
  const performance = <>
    <div className="arena-performance-row my-4 grid gap-3">
      <dl className="arena-equity">
        <EquityMetrics {...metrics} />
        <div><dt>내 순위</dt><dd style={{ fontSize: fittedMetricSize(rankLabel, 18) }}>{rankLabel}</dd></div>
      </dl>
      {share}
    </div>
    {notes('arena-performance-note')}
  </>
  const workspace = { reservedOrders: c.reservedOrders === true, snapshot, visibilityControl: <PortfolioVisibility visibility={visibility} />, buyingPowerLabel: funds.buyingPowerLabel, performance, phoneCard, member: query.memberId, competitionId: c.id, account: tradingAccount, revision, refresh, halted }
  return <ArenaListPollContext.Provider value={listPoll}>
    {!instrumentOpen && <header className="arena-terminal-toolbar">
      <ArenaHomeLink id={c.id} />
    </header>}
    {query.error && <ReadError message={query.error} onRetry={refresh} />}
    <ArenaSpotWorkspace {...workspace} />
    <PendingArenaFx member={workspace.member} id={c.id} refresh={refresh} />
  </ArenaListPollContext.Provider>
}

type EquityProps = {
  snapshot?: AccountValuation; account: Account
  serverEquity: string | null; serverLabel: string; finalPercent: string | null
}

function useEquity({ snapshot, account, serverEquity, serverLabel, finalPercent }: EquityProps) {
  const price = useLivePrices()
  const amount = snapshot ? accountEquity(snapshot, price) : serverEquity
  const equity = amount != null ? `${arenaNumber(amount, 0)}원` : snapshot
    ? amountLabel(null, snapshot.valuation.status, snapshot.valuation.reason) : serverLabel
  const percent = finalPercent ?? accountReturn(amount, account)
  const percentLabel = arenaPercent(percent)
  const tone = percentLabel.startsWith('+') ? 'feature-up' : percentLabel.startsWith('-') ? 'feature-down' : undefined
  return { equity, percent, percentLabel, tone }
}

function PhoneEquity(props: EquityProps) {
  const { equity, percent, percentLabel, tone } = useEquity(props)
  return <>
    <p className="mobile-account-value"><span className="sr-only">현재 평가금액 </span>{equity}</p>
    <p className="mobile-account-change">수익률 <span className={tone} title={percent ?? undefined}>{percentLabel}</span></p>
  </>
}

function EquityMetrics(props: EquityProps) {
  const { equity, percent, percentLabel, tone } = useEquity(props)
  return <>
    <div><dt title={props.snapshot?.valuation.exits.length ? '현금과 보유 종목의 현재가 평가금액을 더한 금액입니다.' : undefined}>현재 평가금액</dt>
      <dd style={equity.endsWith('원') ? { fontSize: fittedMetricSize(equity, 23), whiteSpace: 'nowrap' } : undefined}>{equity}</dd>
    </div>
    <div><dt>수익률</dt><dd style={{ fontSize: fittedMetricSize(percentLabel, 18) }} title={percent ?? undefined} className={tone}>{percentLabel}</dd></div>
  </>
}
