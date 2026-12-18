import Decimal from 'decimal.js'
import { usePortfolioVisibility } from '../../lib/arena/use-portfolio-visibility'
import { ShareActions } from '../market/AssetShareActions'
import { arenaRankSnapshot } from '../../lib/asset-share'
import { equityExposures, useLiveEquity, type AccountValuation } from '../../lib/arena/live-equity'
import { amountLabel, useBuyingPower } from '../../lib/arena/use-buying-power'
import { ArenaFuturesWorkspace } from './ArenaFuturesWorkspace'
import { PendingArenaFx } from './PendingArenaFx'
import { useMemo, useState } from 'react'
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
      : <><ArenaHomeLink />{query.loading ? null
        : query.error ? <p role="alert">{query.error} <button onClick={query.reload}>다시 시도</button></p>
        : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>현재 공개된 월간 대회가 없어요.</h2></div>}</>}
  </div>
}
function ArenaHomeLink({ id }: { id?: string }) {
  return <Link className="feature-button arena-home-link whitespace-nowrap" to={id ? competitionHref(id) : '/competitions?view=leaderboard'}>Arena 메인</Link>
}
function ArenaAccount({ competition: c }: { competition: Competition }) {
  const [revision, setRevision] = useState(0)
  const [mode, setMode] = useState<'spot' | 'futures'>('spot')
  const refresh = () => setRevision(v => v + 1)
  const query = useArenaRead<Account | null>(accountPath(c.id), true, revision, true, 15000)
  // Participants hear their fills, conversions, funding and closes; each notice (and reconnection)
  // rereads the REST pages, and the order and holding lists poll less often meanwhile.
  const notices = useArenaNotices(query.data ? c.id : null, setRevision)
  const listPoll = arenaListPollMs(notices.live)
  const visibility = usePortfolioVisibility(query.data ? c.id : null)
  const funds = useBuyingPower(query.data ? c.id : null, revision)
  const standings = useArenaRead<Board>(query.data ? `/me${competitionPath(c.id)}/leaderboard?limit=1` : null, true, revision, false, c.status === 'running' ? 60000 : 0)
  const valuation = useArenaRead<AccountValuation>(query.data && c.status === 'running' ? `/me${competitionPath(c.id)}/net-liquidation` : null, true, revision, false, 15000)
  const snapshot = valuation.data?.competitionId === c.id && valuation.data.reportingCurrency === 'KRW' ? valuation.data : undefined
  const exposures = useMemo(() => equityExposures(snapshot), [snapshot])
  if (!query.data || !query.memberId) return <><ArenaHomeLink id={c.id} />
    {query.loading ? null
      : query.error ? <p role="alert">{query.error} <button onClick={query.reload}>다시 시도</button></p>
      : <div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>이 대회에 아직 참가하지 않았어요.</h2><p>닉네임 공개에 동의하고 직접 참가해 주세요.</p><ArenaAdmission competition={c} signedIn account={query} /><button className="feature-text-link" onClick={query.reload}>계좌 다시 확인</button></div>}
  </>
  const account = query.data
  const tradingAccount = { ...account, tradingEnabled: account.tradingEnabled && !query.loading && !query.error }
  const board = standings.data
  const mine = board?.mine?.participantId === account.participantId ? board.mine : null
  const valued = mine?.valuationStatus === 'available' && board?.status !== 'pending_settlement'
  const settled = c.status === 'finished'
  const finalResult = settled && valued && mine.equityKrw != null && mine.returnPercent != null ? mine : null
  const rank = valued && board?.status === 'available' ? mine.rank : null
  const evaluatedAt = board?.evaluatedAt
  const rankLabel = rank != null ? `${rank}위` : mine ? '평가 대기' : '—'
  const performance = <>
    <div className="arena-performance-row my-4 grid gap-3">
      <dl className="arena-equity">
        <EquityMetrics snapshot={snapshot} exposures={exposures} account={account}
          serverEquity={finalResult ? finalResult.equityKrw : funds.equityKrw} serverLabel={funds.equityLabel} finalPercent={finalResult?.returnPercent ?? null} />
        <div><dt>내 순위</dt><dd style={{ fontSize: fittedMetricSize(rankLabel, 18) }}>{rankLabel}</dd></div>
      </dl>
      <section className="arena-rank-share grid items-center [justify-content:start]" aria-labelledby="arena-rank-share-title">
        <h3 id="arena-rank-share-title">공유하기</h3>
        <ShareActions capture={rank != null && evaluatedAt ? () => arenaRankSnapshot(c.id, c.name, rank, evaluatedAt) : null} copyLabel="순위 문구 복사" />
      </section>
    </div>
    {standings.error && <p role="alert">{standings.error} <button type="button" onClick={standings.reload}>다시 확인</button></p>}
  </>
  const workspace = { performanceIds: exposures.map(leg => leg.id), visibilityControl: <PortfolioVisibility visibility={visibility} />, buyingPowerLabel: funds.buyingPowerLabel, performance, member: query.memberId, competitionId: c.id, account: tradingAccount, revision, refresh }
  return <ArenaListPollContext.Provider value={listPoll}>
    <header className="arena-terminal-toolbar">
      <ArenaHomeLink id={c.id} />
      <nav className="arena-trade-modes flex" aria-label="매매 방식">
        <button type="button" aria-pressed={mode === 'spot'} onClick={() => setMode('spot')}>일반 매매</button>
        <button type="button" aria-pressed={mode === 'futures'} onClick={() => setMode('futures')}>선물 매매</button>
      </nav>
    </header>
    {query.error && <p role="alert">{query.error} <button onClick={refresh}>계좌 다시 확인</button></p>}
    {mode === 'spot' ? <ArenaSpotWorkspace {...workspace} /> : <ArenaFuturesWorkspace {...workspace} valuationExits={snapshot?.valuation.status === 'available' ? snapshot.valuation.exits : undefined} />}
    <PendingArenaFx member={workspace.member} id={c.id} refresh={refresh} />
  </ArenaListPollContext.Provider>
}

function EquityMetrics({ snapshot, exposures, account, serverEquity, serverLabel, finalPercent }: {
  snapshot?: AccountValuation; exposures: ReturnType<typeof equityExposures>; account: Account
  serverEquity: string | null; serverLabel: string; finalPercent: string | null
}) {
  const live = useLiveEquity(snapshot, exposures)
  const amount = snapshot ? (snapshot.valuation.status === 'available' ? live : null) : serverEquity
  const equity = amount != null ? `${arenaNumber(amount, 0)}원` : snapshot
    ? amountLabel(null, snapshot.valuation.status, snapshot.valuation.reason) : serverLabel
  const percent = finalPercent ?? accountReturn(amount, account)
  const percentLabel = arenaPercent(percent)
  return <>
    <div><dt title={exposures.length ? "서버 평가금액에 보유 종목의 실시간 가격 변동을 반영한 추정치입니다. 선물은 보유 표의 현재가로 평가합니다." : undefined}>현재 평가금액</dt>
      <dd style={equity.endsWith('원') ? { fontSize: fittedMetricSize(equity, 23), whiteSpace: 'nowrap' } : undefined}>{equity}</dd>
    </div>
    <div><dt>수익률</dt><dd style={{ fontSize: fittedMetricSize(percentLabel, 18) }} title={percent ?? undefined} className={percentLabel.startsWith('+') ? 'feature-up' : percentLabel.startsWith('-') ? 'feature-down' : undefined}>{percentLabel}</dd></div>
  </>
}
