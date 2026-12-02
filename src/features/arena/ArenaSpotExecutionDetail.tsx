import Decimal from 'decimal.js'
import { arenaDate, type Product } from '../../lib/arena/api'
import { exchangeRateText } from '../../lib/arena/history-display'
import { useArenaRead } from '../../lib/arena/use-arena'
import { tradingPath, type ExecutionDetail } from '../../lib/arena/trading'
import { personalQuantityUnit } from '../../lib/personal/api'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import './arena-spot-receipt.css'

export function ArenaSpotExecutionDetail({ competitionId, executionId, product }: { competitionId: string; executionId: string; product?: Product }) {
  const query = useArenaRead<ExecutionDetail>(`${tradingPath(competitionId)}/spot-executions/${encodeURIComponent(executionId)}`, true)
  if (query.error) return <p role="alert">{query.error} <button className="feature-text-link" onClick={query.reload}>체결 다시 확인</button></p>
  const trade = query.data
  if (!trade) return null
  const rule = product?.marketId === trade.marketId && product.currency === trade.currency ? product : undefined
  const hasFee = !new Decimal(trade.feeAmount).isZero()
  return <>
    <div className="spot-receipt-total"><span>{trade.side === 'sell' ? '입금액' : '출금액'}</span>
      <strong><CompactAmount value={trade.cashAmount} unit={trade.currency} /></strong>
    </div>
    <dl className="spot-receipt-values">
      <div><dt>체결 수량</dt><dd><CompactAmount value={trade.quantity} unit={personalQuantityUnit(trade)} quantityStep={rule?.quantityStep ?? null} /></dd></div>
      <div><dt>체결가</dt><dd><CompactAmount value={trade.price} unit={trade.currency} priceTick={rule?.priceTick ?? null} /></dd></div>
      {hasFee && <><div><dt>체결금액</dt><dd><CompactAmount value={trade.grossAmount} unit={trade.currency} /></dd></div>
        <div><dt>수수료</dt><dd><CompactAmount value={trade.feeAmount} unit={trade.currency} /></dd></div></>}
      {trade.currency !== trade.reportingCurrency && trade.reportingRate && <div><dt>체결 당시 환율</dt><dd title={trade.reportingRate}>{exchangeRateText(trade.reportingRate, trade.currency, trade.reportingCurrency, 4)}</dd></div>}
      <div><dt>체결 시각</dt><dd>{arenaDate(trade.executedAt)}</dd></div>
    </dl>
  </>
}
