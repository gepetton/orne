import { useState } from 'react'
import { personalAsset } from '../../lib/personal/api'
import { OrderRecord } from '../../shared/trading/OrderRecord'
import { OrderHistoryPanel } from '../../shared/trading/OrderHistoryPanel'
import { OrderRows, useOrderPages } from '../../shared/trading/order-pages'
import { ReservedCondition } from '../../shared/trading/ReservedCondition'
import { TradeReceiptHead } from '../../shared/trading/TradeReceiptHead'
import { CompactAmount } from '../../shared/trading/HoldingAmount'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

/* DEVELOPMENT ONLY. Orders nobody placed, for the page of a visitor: twelve of the instrument on the chart, the first of them reserved. */
type Row = { id: string; marketId: string; side: 'BUY' | 'SELL'; method: '시장가' | '지정가' | '예약'; quantity: string; price: string; state: '감시 중' | '대기 중' | '체결' | '취소'; at: string }
const rows = (marketId: string): Row[] => {
  return [
    { id: '0', marketId, side: 'BUY', method: '예약', quantity: '2', price: '190000', state: '감시 중', at: '2026-12-25T05:40:00Z' },
    { id: '1', marketId, side: 'BUY', method: '지정가', quantity: '3', price: '168000', state: '대기 중', at: '2026-12-25T05:12:00Z' },
    { id: '2', marketId, side: 'SELL', method: '지정가', quantity: '2', price: '181500', state: '체결', at: '2026-12-25T02:40:00Z' },
    { id: '4', marketId, side: 'BUY', method: '시장가', quantity: '10', price: '1748540', state: '체결', at: '2026-12-24T01:31:00Z' },
    { id: '5', marketId, side: 'BUY', method: '지정가', quantity: '4', price: '162000', state: '취소', at: '2026-12-23T04:18:00Z' },
    { id: '6', marketId, side: 'SELL', method: '시장가', quantity: '1', price: '175200', state: '체결', at: '2026-12-22T05:02:00Z' },
    { id: '7', marketId, side: 'BUY', method: '지정가', quantity: '6', price: '170500', state: '체결', at: '2026-12-22T00:47:00Z' },
    { id: '8', marketId, side: 'BUY', method: '지정가', quantity: '1', price: '169000', state: '체결', at: '2026-12-21T02:26:00Z' },
    { id: '9', marketId, side: 'SELL', method: '지정가', quantity: '3', price: '178000', state: '체결', at: '2026-12-18T06:11:00Z' },
    { id: '10', marketId, side: 'BUY', method: '시장가', quantity: '2', price: '342400', state: '체결', at: '2026-12-18T01:03:00Z' },
    { id: '11', marketId, side: 'BUY', method: '예약', quantity: '5', price: '166000', state: '취소', at: '2026-12-17T03:45:00Z' },
    { id: '12', marketId, side: 'BUY', method: '지정가', quantity: '2', price: '164500', state: '체결', at: '2026-12-16T05:20:00Z' },
  ]
}
export default function HistoryExample({ marketId }: { marketId: string }) {
  const [cancelled, setCancelled] = useState<string[]>([]), [detail, setDetail] = useState<Row | null>(null), pages = useOrderPages({ feed: marketId, hasMore: false, more: () => {} })
  const shown = rows(marketId).map(row => cancelled.includes(row.id) ? { ...row, state: '취소' as const } : row)
  const nameOf = (row: Row) => personalAsset(row)?.name.ko ?? row.marketId
  return <OrderHistoryPanel pages={pages}>
    <OrderRows pages={pages}>{shown.map(row => <OrderRecord key={row.id} ticket name={nameOf(row)} icon={personalAsset(row)?.icon}
      side={row.side} method={row.method} createdAt={row.at} currency="KRW" unit="주" quantity={row.quantity} limitPrice={row.method === '시장가' ? null : row.price}
      filledAmount={() => <CompactAmount value={row.price} unit="KRW" />} filledQuantity={row.state === '체결' ? row.quantity : '0'} status={row.state === '체결' ? null : row.state}
      notes={<ReservedCondition status={row.state === '감시 중' ? 'watching' : ''} reserved={row.method === '예약' ? { watchPrice: '189500', watchDirection: 'at_or_above', triggeredAt: null, triggerPrice: null } : null} currency="KRW" />}
      onCancel={row.state === '감시 중' || row.state === '대기 중' ? () => setCancelled(current => [...current, row.id]) : undefined} onDetail={() => setDetail(row)} />)}</OrderRows>
    {detail && <FeatureDialog title="체결 상세" className="personal-receipt" onClose={() => setDetail(null)}>
      <div className="personal-receipt-body"><TradeReceiptHead icon={personalAsset(detail)?.icon} name={nameOf(detail)} side={detail.side} label={detail.side === 'BUY' ? '매수' : '매도'} time={detail.at} /></div>
      <button className="personal-receipt-close" type="button" onClick={() => setDetail(null)}>닫기</button>
    </FeatureDialog>}
  </OrderHistoryPanel>
}
