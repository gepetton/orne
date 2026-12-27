import { useState, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { currencyLabel } from '../../lib/currency'
import { arenaDate } from '../../lib/arena/api'
import { formatTradeMoney, formatTradeQuantity, formatTradeRate, formatTradeUnitPrice } from '../../lib/trading-format'
import { useArenaRead } from '../../lib/arena/use-arena'
import { instrumentName, personalAsset, personalPath, personalQuantityUnit, type Product, type Receipt, type TradeDetail, type TradeReporting } from '../../lib/personal/api'
import { TradeReceiptHead } from '../../shared/trading/TradeReceiptHead'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import './personal-trade-detail.css'

type ReceiptProps = { id: string; onClose: () => void; products?: Product[] }

export function PersonalTradeDetail({ id, products, onClose }: ReceiptProps) {
  return <FeatureDialog title="체결 상세" className="personal-receipt" onClose={onClose}>
    <PersonalTradeReceipt id={id} products={products} />
    <ReceiptClose onClose={onClose} />
  </FeatureDialog>
}

export function PersonalOrderTrades({ id, products, onClose }: ReceiptProps) {
  const receipt = useArenaRead<Receipt>(`${personalPath}/orders/${encodeURIComponent(id)}`, true)
  const [selection, setSelection] = useState('')
  const tradeIds = receipt.data?.tradeIds ?? []
  const selected = tradeIds.includes(selection) ? selection : tradeIds[tradeIds.length - 1]
  const index = selected ? tradeIds.indexOf(selected) : -1
  const nav = tradeIds.length > 1 && <div className="personal-receipt-nav flex items-center" role="group" aria-label="체결 건">
    <button type="button" aria-label="이전 체결" disabled={index <= 0} onClick={() => setSelection(tradeIds[index - 1] ?? '')}>‹</button>
    <span aria-live="polite">{index + 1} / {tradeIds.length}</span>
    <button type="button" aria-label="다음 체결" disabled={index >= tradeIds.length - 1} onClick={() => setSelection(tradeIds[index + 1] ?? '')}>›</button>
  </div>

  return <FeatureDialog title="체결 상세" className="personal-receipt" onClose={onClose}>
    {receipt.error && <p className="feature-dialog-content" role="alert">{receipt.error} <button className="feature-text-link" type="button" onClick={receipt.reload}>다시 불러오기</button></p>}
    {receipt.data && !selected && <p className="feature-dialog-content">이 주문의 체결 기록이 없습니다.</p>}
    {selected && <PersonalTradeReceipt key={selected} id={selected} products={products} nav={nav} />}
    <ReceiptClose onClose={onClose} />
  </FeatureDialog>
}

/** Immutable owned execution and captured FX evidence; no recalculation from today's market. */
function PersonalTradeReceipt({ id, products, nav }: { id: string; products?: Product[]; nav?: ReactNode }) {
  const path = `${personalPath}/trades/${encodeURIComponent(id)}`
  const receipt = useArenaRead<TradeDetail>(path, true)
  const reporting = useArenaRead<TradeReporting>(`${path}/reporting`, true)
  const trade = receipt.data
  const fx = reporting.data

  if (receipt.error) return <p className="feature-dialog-content" role="alert">{receipt.error} <button className="feature-text-link" type="button" onClick={receipt.reload}>체결 다시 확인</button></p>
  if (!trade) return null

  const product = products?.find(p => p.marketId === trade.marketId && p.currency === trade.currency)
  const unitPrice = (value: string, currency: string) => formatTradeUnitPrice(value, currency, product?.priceTick)
  const sale = trade.side === 'SELL'
  const formatQuantity = (value: string) => formatTradeQuantity(value, product?.quantityStep)
  const unit = personalQuantityUnit(trade)
  const multipleFills = trade.fills.length > 1
  const price = multipleFills
    ? new Decimal(trade.notional).div(trade.quantity).toFixed()
    : trade.fills[0]?.price

  return <div className="personal-receipt-body">
    <TradeReceiptHead icon={personalAsset(trade)?.icon} name={instrumentName(trade.instrumentId)} side={trade.side} label={sale ? '매도' : '매수'} time={trade.executedAt} nav={nav} />
    <dl className="personal-receipt-summary" aria-label="체결 내역">
      <ReceiptRow label="체결금액" value={trade.notional} unit={trade.currency} variant="total" />
      <ReceiptRow label={multipleFills ? '평균 체결가' : '체결가'} value={price} format={unitPrice} unit={trade.currency} variant="metric" />
      <ReceiptRow label="체결 수량" value={trade.quantity} format={formatQuantity} unit={unit} variant="metric" />
      {sale && <ReceiptRow label="실현 손익" value={trade.realizedNet} unit={trade.currency} signed />}
      {!new Decimal(trade.fee).isZero() && <ReceiptRow label="수수료" value={trade.fee} unit={trade.currency} />}
    </dl>
    <div className="personal-receipt-holdings">
      <dl>
        {sale && <>
          <ReceiptRow label="매도분 원가" value={trade.allocatedCost} unit={trade.currency} />
          {!new Decimal(trade.allocatedBuyFee).isZero() && <ReceiptRow label="배분된 매수 수수료" value={trade.allocatedBuyFee} unit={trade.currency} />}
        </>}
        <ReceiptRow label="체결 후 보유 수량" value={trade.remainingQuantity} format={formatQuantity} unit={unit} />
        {fx && <ReceiptRow label="남은 보유분 원화 원가" value={fx.remainingBasisKrw} unit="KRW" />}
      </dl>
    </div>
    {trade.fills.length > 0 && <details className="personal-receipt-disclosure">
      <summary>호가별 체결 내역</summary>
      <table className="personal-receipt-fills w-full table-fixed">
        <thead><tr><th scope="col">체결가</th><th scope="col">수량</th><th scope="col">금액</th></tr></thead>
        <tbody>{trade.fills.map((fill, index) => <tr key={index}>
          <td title={fill.price}>{receiptValue(detailDecimal(fill.price, 8), trade.currency)}</td>
          <td title={fill.quantity}>{receiptValue(detailDecimal(fill.quantity, 8), unit)}</td>
          <td title={fill.notional}>{receiptValue(formatTradeMoney(fill.notional, trade.currency), trade.currency)}</td>
        </tr>)}</tbody>
      </table>
    </details>}
    <details className="personal-receipt-disclosure" hidden={!reporting.error && (!fx || (fx.method === 'identity' && !sale && fx.status === 'available'))}>
      <summary>적용 환율{sale && ' 및 원화 손익'}</summary>
      {reporting.error && <p role="alert">환율 기록을 불러오지 못했어요. <button className="feature-text-link" type="button" onClick={reporting.reload}>다시 확인</button></p>}
      {fx && <>
        {fx.status !== 'available' && <p role="status">당시 환율 기록이 없어요.</p>}
        {fx.status === 'available' && sale && fx.realizedNetKrw === null && <p role="status">과거 매수분의 원화 원가가 없어 원화 손익을 표시할 수 없어요.</p>}
        <dl aria-label={sale ? '원화 손익' : '원화 원가와 환율'}>
          {sale && <>
            <ReceiptRow label="원화 실현 손익" value={fx.realizedNetKrw} unit="KRW" signed />
            <ReceiptRow label="자산 가격 손익" value={fx.realizedAssetPnlKrw} unit="KRW" signed />
            <ReceiptRow label="환율 손익" value={fx.realizedFxPnlKrw} unit="KRW" signed />
          </>}
          {fx.method !== 'identity' && <ReceiptRow label={`체결 당시 환율 (${receiptValue('1', trade.currency)})`} value={fx.rate} format={value => detailDecimal(value, 4)} unit="KRW" />}
        </dl>
        {fx.method === 'direct_midpoint_reference' && <p>환율 출처 {fx.marketId}<br />관측 시각 {arenaDate(fx.sourceAt)}</p>}
        {fx.method === 'usd_krw_publication_reference' && <p>환율 출처 Open Exchange Rates<br />발표 시각 {arenaDate(fx.sourceAt)}</p>}
      </>}
    </details>
  </div>
}

function detailDecimal(value: string, maxDigits: number) {
  return formatTradeRate(value, maxDigits).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')
}

function receiptValue(amount: string, unit: string, signed = false) {
  const sign = signed && /^[0-9]/.test(amount) && /[1-9]/.test(amount) ? '+' : ''
  if (unit === 'USD') return amount.startsWith('-') ? `−$${amount.slice(1)}` : `${sign}$${amount}`
  const spacing = unit === 'KRW' || unit === '주' || unit === '계약' ? '' : ' '
  return `${sign}${amount}${spacing}${currencyLabel(unit)}`
}

function ReceiptClose({ onClose }: { onClose: () => void }) {
  return <button className="personal-receipt-close" type="button" onClick={onClose}>닫기</button>
}

function ReceiptRow({ label, value, unit, variant, signed, format = formatTradeMoney }: { label: string; value?: string | null; unit: string; variant?: 'total' | 'metric'; signed?: boolean; format?: (value: string, unit: string) => string }) {
  const formatted = value == null ? '—' : receiptValue(format(value, unit), unit, signed)
  const tone = signed && value != null ? Math.sign(new Decimal(value).comparedTo(0)) : 0
  return <div className={variant ? `personal-receipt-row personal-receipt-${variant}` : 'personal-receipt-row'} data-long={variant === 'total' && formatted.length > 16 || undefined}
    data-tone={tone > 0 ? 'up' : tone < 0 ? 'down' : undefined}>
    <dt>{label}</dt>
    <dd title={value ?? undefined}>{formatted}</dd>
  </div>
}
