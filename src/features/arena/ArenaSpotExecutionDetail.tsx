import Decimal from 'decimal.js'
import { type Product } from '../../lib/arena/api'
import { exchangeRateText } from '../../lib/arena/history-display'
import { useArenaRead } from '../../lib/arena/use-arena'
import { tradingPath, type ExecutionDetail } from '../../lib/arena/trading'
import { arenaSpotUnit } from '../../lib/arena/product-universe'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { TradeReceiptHead } from '../../shared/trading/TradeReceiptHead'
import '../personal/personal-trade-detail.css'

export function ArenaSpotExecutionDetail({ competitionId, executionId, known, product, name, label, icon }: { competitionId: string; executionId: string; /** Already read by the row; nothing is read again. */ known?: ExecutionDetail; product?: Product; name: string; label: string; icon?: string }) {
  const query = useArenaRead<ExecutionDetail>(known ? null : `${tradingPath(competitionId)}/spot-executions/${encodeURIComponent(executionId)}`, true)
  if (query.error) return <p role="alert">{query.error} <button className="feature-text-link" onClick={query.reload}>체결 다시 확인</button></p>
  const trade = known ?? query.data
  if (!trade) return null
  const rule = product?.marketId === trade.marketId && product.currency === trade.currency ? product : undefined
  const hasFee = !new Decimal(trade.feeAmount).isZero()
  const ended = trade.endSettlement === true
  const row = 'personal-receipt-row'
  return <>
    <TradeReceiptHead icon={icon} name={name} side={ended ? undefined : trade.side.toUpperCase()} label={label} time={trade.executedAt} />
    <dl className="personal-receipt-summary" aria-label={ended ? '평가 내역' : '체결 내역'}>
      <div className={`${row} personal-receipt-total`}><dt>{ended ? '평가금액' : trade.side === 'sell' ? '입금액' : '출금액'}</dt>
        <dd><CompactAmount value={trade.cashAmount} unit={trade.currency} /></dd>
      </div>
      <div className={`${row} personal-receipt-metric`}><dt>{ended ? '평가 가격' : '체결가'}</dt><dd><CompactAmount value={trade.price} unit={trade.currency} priceTick={rule?.priceTick ?? null} /></dd></div>
      <div className={`${row} personal-receipt-metric`}><dt>{ended ? '평가 수량' : '체결 수량'}</dt><dd><CompactAmount value={trade.quantity} unit={arenaSpotUnit(trade)} quantityStep={rule?.quantityStep ?? null} /></dd></div>
      {hasFee && <><div className={row}><dt>{ended ? '수수료 반영 전 금액' : '체결금액'}</dt><dd><CompactAmount value={trade.grossAmount} unit={trade.currency} /></dd></div>
        <div className={row}><dt>수수료</dt><dd><CompactAmount value={trade.feeAmount} unit={trade.currency} /></dd></div></>}
      {trade.currency !== trade.reportingCurrency && trade.reportingRate && <div className={row}><dt>{ended ? '평가 환율' : '체결 당시 환율'}</dt><dd title={trade.reportingRate}>{exchangeRateText(trade.reportingRate, trade.currency, trade.reportingCurrency, 4)}</dd></div>}
    </dl>
  </>
}
