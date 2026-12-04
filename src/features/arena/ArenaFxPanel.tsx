import { useEffect, useRef, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { memberApi } from '../../lib/account/api'
import { authStore } from '../../lib/auth/session'
import { arenaDate, type Account } from '../../lib/arena/api'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { terminalFailure, tradingError, tradingPath } from '../../lib/arena/trading'
import { fxError, fxPendingKey, readFxQuote, readPendingFx, type Conversion, type FxPreview, type PendingFx } from '../../lib/arena/fx'
import { formatTradeMoney } from '../../lib/trading-format'
import { exchangeRateText } from '../../lib/arena/history-display'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

export function ArenaFxPanel({ member, id, account, revision, refresh }: { member: string; id: string; account: Account; revision: number; refresh: () => void }) {
  const [open, setOpen] = useState(false)
  const [restored] = useState(() => { try { return { pending: readPendingFx(member, id), failed: false } } catch { return { pending: null, failed: true } } })
  const [pending, setPending] = useState<PendingFx | null>(restored.pending), [review, setReview] = useState<PendingFx | null>(null)
  const [from, setFrom] = useState(account.balances[0]?.currency ?? ''), [to, setTo] = useState(account.balances[1]?.currency ?? '')
  const [amount, setAmount] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [receipt, setReceipt] = useState<Conversion | null>(null)
  const [now, setNow] = useState(Date.now)
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (!open) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [open])
  const current = () => alive.current && member === authStore.getSnapshot().user?.member.id
  const history = useTradingPage<Conversion>(id, 'conversions', revision)
  const balance = account.balances.find(b => b.currency === from)
  const valid = account.tradingEnabled && from !== to && !!to && /^\d{1,30}(\.\d{1,18})?$/.test(amount) && new Decimal(amount).gt(0) && !!balance && new Decimal(amount).lte(balance.availableCash)
  const active = pending ?? review
  const expired = !!active && new Date(active.preview.expiresAt).getTime() <= now
  async function preview(e: FormEvent) {
    e.preventDefault(); if (!valid || lock.current || pending || restored.failed) return
    lock.current = true; setBusy(true); setError(''); setReceipt(null)
    try {
      const q = await readFxQuote(id, from, to)
      const p = await memberApi<FxPreview>(`${tradingPath(id)}/fx-preview?${new URLSearchParams({ quoteId: q.id, sourceAmount: amount })}`)
      if (current()) { setNow(Date.now()); setReview({ body: { clientKey: crypto.randomUUID(), quoteId: p.quoteId, sourceAmount: p.sourceAmount, mode: p.mode }, preview: p }) }
    } catch (e) { if (current()) setError(fxError(e) ?? tradingError(e)) }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  async function submit() {
    if (!active || lock.current || !current() || (!pending && (expired || !account.tradingEnabled))) return
    lock.current = true; setBusy(true); setError('')
    try { sessionStorage.setItem(fxPendingKey(member, id), JSON.stringify(active)); setPending(active) }
    catch { setError('환전 복구 정보를 저장하지 못했습니다.'); lock.current = false; setBusy(false); return }
    try {
      const result = await memberApi<Conversion>(`${tradingPath(id)}/conversions`, { method: 'POST', body: active.body })
      sessionStorage.removeItem(fxPendingKey(member, id))
      if (current()) { setPending(null); setReview(null); setReceipt(result); refresh() }
    } catch (e) {
      if (terminalFailure(e)) { sessionStorage.removeItem(fxPendingKey(member, id)); if (current()) { setPending(null); setReview(null) } }
      if (current()) setError(fxError(e) ?? tradingError(e))
    } finally { lock.current = false; if (current()) setBusy(false) }
  }
  return <section className="arena-fx-panel">
    <div className="feature-toolbar"><button className="feature-button whitespace-nowrap" onClick={() => setOpen(true)}>{pending ? '환전 결과 확인' : '환전하기'}</button><span className="feature-footnote">대회에 등록된 통화·유효한 모의 환율 견적만 사용합니다.</span></div>
    <details><summary>환전 내역</summary>{history.error ? <p role="alert">{history.error} <button onClick={history.reload}>다시 확인</button></p> : history.loading ? null : <><table className="feature-table [font-variant-numeric:tabular-nums]"><thead><tr><th>환전 시각</th><th>출금</th><th>포함 수수료</th><th>입금</th><th>적용 환율</th></tr></thead><tbody>{history.items.map(x => <tr key={x.id}><td>{arenaDate(x.executedAt)}{x.endSettlement && ' · 대회 종료'}</td><td><CompactAmount value={x.debitedAmount} unit={x.fromCurrency} /></td><td><CompactAmount value={x.feeAmount} unit={x.fromCurrency} /></td><td><CompactAmount value={x.creditedAmount} unit={x.toCurrency} /></td><td title={x.rate}>{exchangeRateText(x.rate, x.fromCurrency, x.toCurrency, 4)}</td></tr>)}</tbody></table>{!history.items.length && <p>환전 내역이 없습니다.</p>}<nav className="leaderboard-pagination items-center" aria-label="환전 내역 페이지"><button disabled={!history.previous} onClick={history.back}>이전</button><button disabled={history.next == null} onClick={history.more}>다음</button></nav></>}</details>
    {open && <FeatureDialog title="대회 계좌 환전" dismissible={!busy} onClose={() => setOpen(false)}><div className="feature-dialog-content">
      <p>실제 통화를 환전하지 않습니다. 서버에 저장된 모의 환율 견적으로 대회 잔액만 변경합니다.</p>
      {active ? <><dl className="terminal-estimate"><div><dt>출금액</dt><dd><CompactAmount value={active.preview.debitedAmount} unit={active.preview.fromCurrency} /></dd></div><div><dt>포함 수수료</dt><dd><CompactAmount value={active.preview.feeAmount} unit={active.preview.fromCurrency} /></dd></div><div><dt>입금액</dt><dd><CompactAmount value={active.preview.creditedAmount} unit={active.preview.toCurrency} /></dd></div><div><dt>환율</dt><dd title={active.preview.rate}>{exchangeRateText(active.preview.rate, active.preview.fromCurrency, active.preview.toCurrency)}</dd></div></dl><p>{active.preview.mode === 'market_reference' ? 'Upbit 호가 기반 모의 환율' : '합성 예시 환율'} · {arenaDate(active.preview.sourceAt)} 기준 · {arenaDate(active.preview.expiresAt)}까지</p>{expired && !pending && <p role="alert">환율 견적이 만료됐습니다. 금액을 다시 확인해 주세요.</p>}<button className="feature-button primary whitespace-nowrap" disabled={busy || (!pending && (expired || !account.tradingEnabled))} onClick={() => void submit()}>{busy ? '확인 중' : pending ? '같은 환전 확인·재시도' : '동의하고 환전하기'}</button>{!pending && <button className="feature-text-link" disabled={busy} onClick={() => setReview(null)}>금액 다시 입력</button>}</> : <form onSubmit={preview}>
        <label className="my-3 block">출금 통화<select className="feature-select ml-2" value={from} onChange={e => setFrom(e.target.value)} disabled={busy}>{account.balances.map(b => <option key={b.currency}>{b.currency}</option>)}</select></label>
        <label className="my-3 block">입금 통화<select className="feature-select ml-2" value={to} onChange={e => setTo(e.target.value)} disabled={busy}><option value="">선택</option>{account.balances.filter(b => b.currency !== from).map(b => <option key={b.currency}>{b.currency}</option>)}</select></label>
        <label className="my-3 block">출금액 (수수료 포함)<input className="feature-input mt-2" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} /></label><p title={balance?.availableCash}>가용 잔액 {balance ? formatTradeMoney(balance.availableCash, from, true) : '—'} {from}</p>
        <button className="feature-button primary whitespace-nowrap" type="submit" disabled={!valid || busy || restored.failed}>{busy ? '금액 확인 중' : '환전 금액 확인'}</button>
      </form>}
      {restored.failed && <p role="alert">저장된 환전 정보를 복원하지 못했습니다. 내역을 확인해 주세요.</p>}{error && <p role="alert">{error}</p>}{receipt && <p role="status">환전 완료 · <CompactAmount value={receipt.debitedAmount} unit={receipt.fromCurrency} /> 출금 → <CompactAmount value={receipt.creditedAmount} unit={receipt.toCurrency} /> 입금</p>}
    </div></FeatureDialog>}
  </section>
}
