import { currencyLabel, moneyLabel, unitPriceLabel } from '../../lib/currency'
import { useArenaListPoll } from '../../lib/arena/arena-notices'
import { formatTradeMoney, formatTradeQuantity, formatTradeRate } from '../../lib/trading-format'
import { useEffect, useRef, useState } from 'react'
import Decimal from 'decimal.js'
import { memberApi, MemberApiError } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { limitPriceError, quantityError } from '../../lib/account/order-price-filters'
import { instrumentName } from '../../lib/personal/api'
import { arenaDate } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { tradingError, tradingPath } from '../../lib/arena/trading'
import { futuresSide, type ExitPreview, type FuturesCommand, type FuturesExit, type FuturesPosition, type FuturesProduct, type RiskPreview } from '../../lib/arena/futures'
import { futuresRetryLabel, type FuturesCommands } from '../../lib/arena/use-futures-command'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useToastWhen } from '../../shared/ui/Toast'

type FundingPage = { currency: string; items: { id: string; settlementAt: string; appliedDelta: string; balanceAfter: string; rateType: string; appliedRate?: string | null; rateUnit?: string | null; excessLoss: string }[]; nextEventCursor: string | null }
type Close = { kind: string; closedAt: string; currency: string; pricePnl: string; unpaidFunding: string; fee: string; returnedAmount: string; excessLoss: string }
type CloseReview =
  | { kind: 'market'; command: Extract<FuturesCommand, { kind: 'exit' }>; preview: ExitPreview }
  | { kind: 'limit'; command: Extract<FuturesCommand, { kind: 'limit' }> }

const positive = (value: string) => /^\d{1,30}(\.\d{1,18})?$/.test(value) && new Decimal(value).gt(0)

export function ArenaFuturesPosition({ member, id, marginId, label, position, positionsLoading, enabled, revision, commands, onClose }: { member: string; id: string; marginId: string; label: string; position: FuturesPosition | null; positionsLoading: boolean; enabled: boolean; revision: number; commands: FuturesCommands; onClose: () => void }) {
  const listPoll = useArenaListPoll()
  const root = `${tradingPath(id)}/leverage-positions/${encodeURIComponent(marginId)}`
  const held = useArenaRead<FuturesProduct>(position ? `${root}/product` : null, true, revision)
  const product = position && held.data?.id === position.productRuleId && held.data.currency === position.currency ? held.data : null
  const instrument = product ? instrumentName(product.instrumentId) : label
  const positionName = product ? (instrument === product.instrumentId ? product.code : instrument) : label
  const risk = useArenaRead<RiskPreview>(position ? `${root}/risk-preview` : null, true, revision, false, 15000)
  const exits = useTradingPage<FuturesExit>(id, `leverage-positions/${encodeURIComponent(marginId)}/exits`, revision, false, listPoll)
  const [cursor, setCursor] = useState<(string | null)[]>([null])
  const afterId = cursor.at(-1)
  const funding = useArenaRead<FundingPage>(`${root}/funding?limit=20${afterId ? `&afterId=${encodeURIComponent(afterId)}` : ''}`, true, revision, true, listPoll)
  const [type, setType] = useState<'market' | 'limit'>('market')
  const [quantity, setQuantity] = useState(''), [price, setPrice] = useState('')
  const [review, setReview] = useState<CloseReview | null>(null)
  const [busy, setBusy] = useState(false), [close, setClose] = useState<Close | null>(null), [closeMessage, setCloseMessage] = useState('')
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  const issue = product && positive(quantity)
    ? quantityError(product, quantity, type, true) || (type === 'limit' && positive(price) ? limitPriceError(product, price, quantity, true) : null)
    : null
  const valid = !!product && !!position && position.marginId === marginId && !positionsLoading && !issue
    && ['long', 'short'].includes(position.side) && positive(quantity) && new Decimal(quantity).lte(position.quantity)
    && (type === 'market' || positive(price))
  useToastWhen(risk.error)
  useToastWhen(!!risk.data?.liquidationRequired && '청산 기준에 도달한 포지션입니다.')
  useToastWhen(issue)
  useToastWhen(!!position && !held.loading && !product && '보유 포지션의 주문 조건을 확인할 수 없어요.')
  useToastWhen(closeMessage, 'info', 6000)
  async function prepare() {
    if (commands.pending) { if (!commands.busy && !commands.failed) void commands.send(commands.pending); return }
    if (!valid || !enabled || lock.current || commands.busy || commands.failed || !current()) return
    if (type === 'limit') {
      setReview({ kind: 'limit', command: { kind: 'limit', label: positionName, body: {
        clientKey: crypto.randomUUID(), productRuleId: product.id, side: position.side === 'long' ? 'short' : 'long',
        quantity, limitPrice: price, mode: 'simulation', timeInForce: 'GTC', reduceOnly: true, leverage: 1,
      } } })
      return
    }
    lock.current = true; setBusy(true)
    try {
      const preview = await memberApi<ExitPreview>(`${root}/exit-preview?quantity=${encodeURIComponent(quantity)}`)
      if (preview.marginId !== marginId || preview.currency !== position.currency || !new Decimal(preview.quantity).eq(quantity))
        throw new Error('INVALID_EXIT_PREVIEW')
      if (current()) setReview({ kind: 'market', preview, command: { kind: 'exit', label: positionName, marginId, body: { clientKey: crypto.randomUUID(), quantity, mode: 'simulation' } } })
    } catch (e) { if (current()) commands.notify(tradingError(e)) }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  const samePending = !!review && commands.pending?.body.clientKey === review.command.body.clientKey
  const ready = !!review && !commands.failed && !commands.busy && (commands.pending ? samePending :
    enabled && valid && (review.kind === 'market' ? review.preview.tradingEnabled :
      review.command.body.side === (position?.side === 'long' ? 'short' : 'long')))
  async function submit() {
    if (!review || !ready || !current()) return
    const result = await commands.send(review.command)
    if (!current()) return
    setReview(null)
    if (!result) return
    setQuantity('')
    if (result.kind === 'exit' && result.value.marginId === marginId) {
      commands.notify(`포지션을 종료했어요. 반환액 ${moneyLabel(result.value.cashReturn, result.value.currency)}, 남은 수량 ${formatTradeQuantity(result.value.remainingQuantity, product?.quantityStep)}계약`, 'info')
    }
  }
  async function readClose() {
    if (lock.current) return
    lock.current = true; setBusy(true); setCloseMessage('')
    try { const data = await memberApi<Close>(`${root}/close`); if (current()) setClose(data) }
    catch (e) { if (current()) setCloseMessage(e instanceof MemberApiError && e.status === 404 ? '강제청산·대회 종료 정산 기록이 없습니다. 직접 종료 내역은 아래에서 확인하세요.' : tradingError(e)) }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  const riskData = risk.data, fundingData = funding.data
  return <FeatureDialog title={position ? `${positionName} 청산` : positionName === '보유 포지션' ? positionName : `${positionName} 포지션`} dismissible={!commands.busy && !busy} onClose={onClose}><div className="feature-dialog-content">
    {position && <><h3>{futuresSide(position.side)} · {formatTradeQuantity(position.quantity, product?.quantityStep)}계약 · {currencyLabel(position.currency)}</h3><dl className="terminal-estimate"><div><dt>평균 진입가</dt><dd title={position.averageEntryPrice}>{unitPriceLabel(position.averageEntryPrice, position.currency, product?.priceTick, product?.instrumentId)}</dd></div></dl>
      {risk.loading ? null : risk.error ? <button className="feature-button whitespace-nowrap" onClick={risk.reload}>평가 다시 확인</button> : riskData && <><dl className="terminal-estimate">{([['평가손익', riskData.pricePnl], ['증거금 평가액', riskData.equity], ['유지증거금', riskData.maintenanceMargin], ['청산 기준 평가액', riskData.liquidationThreshold], ['전량 종료 예상 반환액', riskData.exitReturn]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd title={v}>{moneyLabel(v, riskData.currency)}</dd></div>)}</dl><p className="text-xs text-muted">{arenaDate(riskData.sourceAt)} 호가 기준 · 이미 반영된 펀딩만 포함</p></>}
      {!review && <div className="my-4">
        <div className="terminal-order-method" role="group" aria-label="포지션 종료 방식">
          <button type="button" aria-pressed={type === 'market'} disabled={busy || commands.busy || !!commands.pending} onClick={() => setType('market')}>시장가</button>
          <button type="button" aria-pressed={type === 'limit'} disabled={busy || commands.busy || !!commands.pending} onClick={() => setType('limit')}>지정가</button>
        </div>
        {type === 'limit' && <><label htmlFor="futures-exit-price">종료 지정가 ({position.currency})</label>
          <div className="terminal-quantity"><input id="futures-exit-price" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} disabled={busy || commands.busy || !!commands.pending} /></div></>}
        <label htmlFor="futures-exit-quantity">종료 수량</label>
        <div className="terminal-quantity"><input id="futures-exit-quantity" inputMode="decimal" value={quantity} onChange={e => setQuantity(e.target.value)} disabled={busy || commands.busy || !!commands.pending} /><button disabled={busy || commands.busy || !!commands.pending} onClick={() => setQuantity(position.quantity)}>전량</button></div>
        {!held.loading && !product && <button className="feature-button whitespace-nowrap" onClick={held.reload}>주문 조건 다시 확인</button>}
        <button className="feature-button mt-3 whitespace-nowrap" disabled={busy || commands.busy || commands.failed || (!commands.pending && (!valid || !enabled))} onClick={() => void prepare()}>{busy || commands.busy ? '확인 중' : commands.pending ? futuresRetryLabel(commands.pending) : '포지션 종료 확인'}</button>
      </div>}
    </>}
    {review && <section aria-label="포지션 종료 확인">
      <h3 title={review.command.body.quantity}>종료 수량 {formatTradeQuantity(review.command.body.quantity, product?.quantityStep)}계약</h3>
      {review.kind === 'market' ? <><dl className="terminal-estimate">{([['반환 증거금', review.preview.releasedMargin], ['실현손익', review.preview.realizedPnl], ['종료 수수료', review.preview.fee], ['예상 반환액', review.preview.cashReturn], ['종료 후 증거금', review.preview.remainingMargin]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd title={v}>{formatTradeMoney(v, review.preview.currency)}</dd></div>)}<div><dt>종료 후 수량</dt><dd title={review.preview.remainingQuantity}>{formatTradeQuantity(review.preview.remainingQuantity, product?.quantityStep)}계약</dd></div></dl><p>금액 단위 {currencyLabel(review.preview.currency)} · {arenaDate(review.preview.sourceAt)} 호가 기준</p><p>선택한 수량만 종료하며 반대 포지션을 새로 열지 않습니다. 해당 수량의 호가가 부족하면 종료 요청 전체가 거절됩니다.</p></> : <p>지정가 <span title={review.command.body.limitPrice}>{unitPriceLabel(review.command.body.limitPrice, position?.currency ?? '', product?.priceTick, product?.instrumentId)}</span>에 보유 포지션을 줄이는 주문입니다.</p>}
      <div className="mt-4 flex gap-3">
        <button className="feature-button primary whitespace-nowrap" disabled={!ready} onClick={() => void submit()}>{commands.busy ? '처리 중' : review.kind === 'limit' ? '지정가 종료 주문' : '동의하고 포지션 종료'}</button>
        <button className="feature-button whitespace-nowrap" disabled={commands.busy || !!commands.pending} onClick={() => setReview(null)}>수정</button>
      </div>
    </section>}
    <h3 className="mt-6">종료 내역</h3>{exits.items.map(e => <dl className="terminal-estimate my-3" key={e.id}><div><dt>{arenaDate(e.exitedAt)} · 수량 {formatTradeQuantity(e.quantity, product?.quantityStep)}계약</dt><dd title={e.price}>{unitPriceLabel(e.price, e.currency, product?.priceTick, product?.instrumentId)}</dd></div><div><dt>반환 증거금 / 실현손익 / 수수료</dt><dd>{[e.releasedMargin, e.realizedPnl, e.fee].map(value => formatTradeMoney(value, e.currency)).join(' / ')}</dd></div><div><dt>반환액</dt><dd title={e.cashReturn}>{moneyLabel(e.cashReturn, e.currency)}</dd></div></dl>)}{!exits.loading && !exits.error && !exits.items.length && <p>직접 종료 내역이 없습니다.</p>}<TradingPageControl data={exits} label="선물 종료 내역 페이지" />
    <h3 className="mt-6">펀딩 내역</h3>
    {fundingData?.items.map(f => <dl className="terminal-estimate my-3" key={f.id}>
      <div><dt>{arenaDate(f.settlementAt)} · {f.rateType === 'regular' ? '일반 펀딩' : f.rateType === 'dividend' ? '배당 특별 펀딩' : f.rateType}</dt>
        <dd title={f.appliedDelta}>{moneyLabel(f.appliedDelta, fundingData.currency)}</dd></div>
      {f.rateUnit === 'ratio' && typeof f.appliedRate === 'string' && /^-?\d+(?:\.\d+)?$/.test(f.appliedRate) &&
        <div><dt>적용 펀딩률</dt><dd title={f.appliedRate}>{formatTradeRate(new Decimal(f.appliedRate).times(100).toFixed(), 4)}%</dd></div>}
      <div><dt>반영 후 증거금</dt><dd title={f.balanceAfter}>{formatTradeMoney(f.balanceAfter, fundingData.currency)}</dd></div>
      <div><dt>증거금 초과 손실</dt><dd title={f.excessLoss}>{formatTradeMoney(f.excessLoss, fundingData.currency)}</dd></div>
    </dl>)}
    {fundingData?.items.length === 0 && <p>반영된 펀딩 내역이 없습니다.</p>}<TradingPageControl data={{ ...funding, previous: cursor.length > 1, next: fundingData?.nextEventCursor ?? null, back: () => setCursor(v => v.slice(0, -1)), more: () => { if (fundingData?.nextEventCursor) setCursor(v => [...v, fundingData.nextEventCursor]) } }} label="펀딩 내역 페이지" />
    <button className="feature-text-link" disabled={busy} onClick={() => void readClose()}>{busy ? '확인 중' : '강제청산·대회 종료 정산 확인'}</button>{close && <dl className="terminal-estimate"><div><dt>{close.kind} · {arenaDate(close.closedAt)}</dt><dd>{currencyLabel(close.currency)}</dd></div>{([['가격 손익', close.pricePnl], ['미납 펀딩', close.unpaidFunding], ['청산·종료 수수료', close.fee], ['반환액', close.returnedAmount], ['증거금 초과 손실', close.excessLoss]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd title={v}>{formatTradeMoney(v, close.currency)}</dd></div>)}</dl>}
  </div></FeatureDialog>
}
