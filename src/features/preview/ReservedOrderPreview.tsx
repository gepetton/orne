import { useState, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { currencyLabel, moneyLabel } from '../../lib/currency'
import { formatTradeQuantity } from '../../lib/trading-format'
import { reservedDirection, reservedOrderError, type OrderMethod } from '../../lib/trading/reserved-order'
import { OrderQuantityShortcuts } from '../../shared/trading/OrderQuantityShortcuts'
import { OrderMethodTabs, ReservedOrderFields } from '../../shared/trading/ReservedOrderFields'
import { ReservedFxNote } from '../../shared/trading/ReservedFxNote'
import { ToastProvider } from '../../shared/ui/Toast'
import { ArenaAutoFx } from '../arena/ArenaAutoFx'
import { OrderRecord } from '../../shared/trading/OrderRecord'
import { ReservedCondition } from '../../shared/trading/ReservedCondition'
import { splitCancelledNote } from '../../lib/trading/split'
import '../../shared/ui/feature-layout.css'
import '../../shared/trading/trading-terminal.css'

/** Development only (see main.tsx). Fixed sample values; nothing here sends a request. */
type Side = 'buy' | 'sell'
type Sample = { currency: string; priceTick: string; referencePrice: string } & Record<Side, { watch: string; order: string }>
const limits = { quantityStep: '1', maxQuantity: '1000', marketMaxQuantity: '1000' }
const samsung: Sample = { currency: 'KRW', priceTick: '100', referencePrice: '186800', buy: { watch: '188000', order: '188500' }, sell: { watch: '184000', order: '183900' } }
const nvidia: Sample = { currency: 'USD', priceTick: '0.01', referencePrice: '180.5', buy: { watch: '182', order: '182.5' }, sell: { watch: '178', order: '177.9' } }
const name = '삼성전자', icon = 'SMSN', unit = '주', available = '25'

function SampleTicket({ initialSide, watch, order, sample = samsung }: { initialSide: Side; watch?: string; order?: string; sample?: Sample }) {
  const product = { ...limits, ...sample }, { referencePrice } = sample
  const [side, setSide] = useState(initialSide)
  const [method, setMethod] = useState<OrderMethod>('reserved')
  const [watchPrice, setWatchPrice] = useState(watch ?? sample[initialSide].watch)
  const [orderPrice, setOrderPrice] = useState(order ?? sample[initialSide].order)
  const [quantity, setQuantity] = useState('10'), [amount, setAmount] = useState('')
  const [input, setInput] = useState<'quantity' | 'amount'>('quantity')
  const number = (value: string) => /^\d+(\.\d+)?$/.test(value) && Number(value) > 0 ? new Decimal(value) : null
  const price = number(orderPrice), byAmount = side === 'buy' && input === 'amount'
  const sized = byAmount ? price && number(amount)?.div(price).floor() : number(quantity)
  const carried = sized?.gt(0) && sized.mod(product.quantityStep).isZero() && sized.lte(side === 'sell' ? available : product.maxQuantity) ? sized : null
  const estimate = method !== 'market' && price && carried ? carried.mul(price).toFixed() : null
  const reserved = { side, watchPrice, orderPrice, referencePrice, priceTick: product.priceTick }
  const valid = !!carried && (method === 'market' || !!price) && (method !== 'reserved' || !reservedOrderError(reserved) && !!reservedDirection(watchPrice, referencePrice))
  function changeSide(next: Side) { setSide(next); setWatchPrice(sample[next].watch); setOrderPrice(sample[next].order) }
  const label = currencyLabel(product.currency)
  const size = <>
    {side === 'buy' && <div className="terminal-order-sides terminal-input-mode [background:var(--ob-feature-well)]" role="group" aria-label="매수 입력 방식">{(['quantity', 'amount'] as const).map(value => <button key={value} type="button" aria-pressed={input === value} onClick={() => setInput(value)}>{value === 'quantity' ? '수량으로' : '금액으로'}</button>)}</div>}
    <label className="block"><span className="terminal-quantity-label block">{byAmount ? `매수 금액 (${label})` : '수량'}</span>
      <span className="terminal-quantity"><input inputMode="decimal" value={byAmount ? amount : quantity} onChange={event => (byAmount ? setAmount : setQuantity)(event.target.value)} /><span>{byAmount ? label : unit}</span></span></label>
    {!byAmount && <OrderQuantityShortcuts product={product} type={method === 'market' ? 'market' : 'limit'} quantity={quantity} setQuantity={setQuantity} available={side === 'sell' ? available : undefined} />}
    {side === 'sell' && <p className="terminal-input-hint">매도 가능 {available}{unit}</p>}
  </>
  return <form className="terminal-ticket min-w-0" aria-label={`${side === 'buy' ? '매수' : '매도'} 주문 예시`} onSubmit={event => event.preventDefault()}>
    <div className="personal-order-scroll">
      <div className="terminal-ticket-heading"><h2>주문</h2></div>
      <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(value => <button key={value} type="button" data-side={value} aria-pressed={side === value} onClick={() => changeSide(value)}>{value === 'buy' ? '매수' : '매도'}</button>)}</div>
      <OrderMethodTabs value={method} onChange={setMethod} />
      {method === 'reserved' ? <ReservedOrderFields side={side} currency={product.currency} priceTick={product.priceTick} referencePrice={referencePrice}
        watchPrice={watchPrice} setWatchPrice={setWatchPrice} orderPrice={orderPrice} setOrderPrice={setOrderPrice}>{size}</ReservedOrderFields> : <>
        {method === 'limit' && <label className="mb-3 block"><span className="terminal-quantity-label block">주문가격 ({label})</span>
          <span className="terminal-quantity"><input inputMode="decimal" value={orderPrice} onChange={event => setOrderPrice(event.target.value)} /></span></label>}
        {size}</>}
    </div>
    <dl className="terminal-estimate">
      {byAmount && carried && <div><dt>예상 수량</dt><dd>{formatTradeQuantity(carried.toFixed(), product.quantityStep)}{unit}</dd></div>}
      <div><dt>{method === 'reserved' ? '예상 금액' : '주문금액'}</dt><dd>{estimate ? moneyLabel(estimate, product.currency) : method === 'market' ? '체결 시 확정' : '—'}</dd></div>
    </dl>
    <button className="terminal-submit" data-side={side} disabled={!valid} type="submit">{side === 'buy' ? '매수' : '매도'} {method === 'reserved' ? '예약' : '주문'}</button>
  </form>
}

const buy = { side: 'BUY', orderPrice: '188500', reserved: { watchPrice: '188000', watchDirection: 'at_or_above', triggeredAt: null, triggerPrice: null } } as const
const sell = { side: 'SELL', orderPrice: '183900', reserved: { watchPrice: '184000', watchDirection: 'at_or_below', triggeredAt: null, triggerPrice: null } } as const
type SampleRecord = (typeof buy | typeof sell) & { label: string; status: string; state: string | null; filled?: string; remaining?: string; cancelled?: string; split?: true; createdAt: string }
const records: SampleRecord[] = [
  { ...buy, label: '감시 중, 매수', status: 'watching', state: '감시 중', remaining: '10', createdAt: '2027-02-03T01:20:11Z' },
  { ...sell, label: '감시 중, 매도', status: 'watching', state: '감시 중', remaining: '10', createdAt: '2027-02-03T01:18:40Z' },
  { ...buy, label: '주문 나감', status: 'open', state: '대기 중', remaining: '10', createdAt: '2027-02-02T05:02:09Z' },
  { ...buy, label: '부분 체결', status: 'partially_filled', state: '부분 체결 대기 중', filled: '4', remaining: '6', createdAt: '2027-02-02T04:12:09Z' },
  { ...sell, label: '체결', status: 'filled', state: null, filled: '10', createdAt: '2027-02-02T02:44:52Z' },
  { ...buy, label: '취소', status: 'cancelled', state: '취소', cancelled: '10', createdAt: '2027-02-01T06:10:33Z' },
  { ...sell, label: '주식 분할로 자동 취소', status: 'cancelled', state: '취소', cancelled: '10', split: true, createdAt: '2027-02-01T00:31:27Z' },
  { ...buy, label: '대회 종료 (Arena)', status: 'expired', state: '대회 종료', cancelled: '10', createdAt: '2027-02-01T00:11:27Z' },
]

function Records({ labelled = false }: { labelled?: boolean }) {
  return <section className="personal-activity" aria-label="주문 내역 예시">{records.map(order => <div key={order.label}>
    {labelled && <p className="mt-4 text-xs text-(--ob-text-muted)">{order.label}</p>}
    <ul className="activity-records"><OrderRecord icon={icon} name={name} side={order.side} method="예약" createdAt={order.createdAt} currency="KRW" unit={unit}
      priceTick={samsung.priceTick} quantityStep={limits.quantityStep} quantity="10" limitPrice={order.orderPrice}
      filledQuantity={order.filled} remainingQuantity={order.remaining} cancelledQuantity={order.cancelled} status={order.state}
      notes={<><ReservedCondition status={order.status} reserved={order.reserved} currency="KRW" priceTick={samsung.priceTick} />{order.split && <small className="activity-split-note">{splitCancelledNote}</small>}</>}
      onCancel={order.remaining ? () => {} : undefined} onDetail={() => {}} /></ul>
  </div>)}</section>
}

function Block({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return <section className={className}><h2 className="mb-3 text-sm font-semibold">{title}</h2>{children}</section>
}
const Shell = ({ children }: { children: ReactNode }) =>
  <div className="feature-page trading-terminal-page w-full"><div className="arena-terminal">{children}</div></div>

/** What a phone shows. The desktop page frames it at 390px so the phone rules apply. */
function PhoneSample({ side }: { side: Side }) {
  return <Shell><div className="px-4 py-5"><SampleTicket initialSide={side} /><h2 className="mt-8 text-sm font-semibold">주문 내역</h2><Records labelled /></div></Shell>
}

const fxEstimate = { mode: 'market_cross_reference', quoteId: 'sample', fromCurrency: 'KRW', toCurrency: 'USD', rate: '1380', feeRate: '0.001', sourceAvailable: '100000000', requiredDebitAmount: '2521019', feeAmount: '2519', creditedAmount: '1825', sourceAt: '2027-02-03T01:20:00Z', expiresAt: '2027-02-03T01:21:00Z', sourceSufficient: true } as const

/** The Arena review as it is for a limit order, with the note a reserved order adds. */
function FxReview() {
  return <div className="rounded-xl border border-(--ob-border) p-6"><h3 className="font-semibold">NVDA 매수</h3>
    <dl className="arena-review-facts">
      <div><dt>주문 방식</dt><dd>예약 (취소 전까지)</dd></div>
      <div><dt>감시 가격</dt><dd>$182.00 이상</dd></div>
      <div><dt>주문가격</dt><dd>$182.50</dd></div>
      <div><dt>주문 수량</dt><dd>10주</dd></div>
    </dl>
    <ArenaAutoFx estimate={fxEstimate} expired={false} disabled onRefresh={() => {}} />
    <ReservedFxNote />
  </div>
}

const wrong: { title: string; side: Side; watch: string; order: string }[] = [
  { title: '감시 가격이 지금 가격과 같음 (막음)', side: 'buy', watch: '186800', order: '187000' },
  { title: '매수 주문 가격이 더 낮음 (알림)', side: 'buy', watch: '188000', order: '187500' },
  { title: '매도 주문 가격이 더 높음 (알림)', side: 'sell', watch: '184000', order: '184500' },
]

export default function ReservedOrderPreview() {
  const frame = new URLSearchParams(window.location.search).get('phone')
  if (frame || window.innerWidth < 768) return <PhoneSample side={frame === 'sell' ? 'sell' : 'buy'} />
  const ticket = (side: Side, watch?: string, order?: string, sample?: Sample) => <div className="grid h-[585px] w-[304px]"><SampleTicket initialSide={side} watch={watch} order={order} sample={sample} /></div>
  return <Shell><div className="mx-auto max-w-[1200px] px-6 py-10">
    <h1 className="text-xl font-bold">예약 주문 시안</h1>
    <p className="mt-2 text-sm text-(--ob-text-muted)">예시 값이라 주문은 나가지 않아요. 삼성전자의 지금 가격은 186,800원으로 고정했고, 입력칸은 직접 바꿔 볼 수 있어요.</p>
    <div className="mt-8 flex flex-wrap gap-10">
      <Block title="PC 매수">{ticket('buy')}</Block>
      <Block title="PC 매도">{ticket('sell')}</Block>
      <Block title="PC 주문 내역" className="min-w-[420px] flex-1"><Records labelled /></Block>
    </div>
    <h2 className="mt-12 text-base font-bold">잘못 넣기 쉬운 경우</h2>
    <div className="mt-4 flex flex-wrap gap-10">{wrong.map(item => <Block key={item.title} title={item.title}>{ticket(item.side, item.watch, item.order)}</Block>)}</div>
    <h2 className="mt-12 text-base font-bold">달러 종목과 Arena 환전 안내</h2>
    <div className="mt-4 flex flex-wrap gap-10">
      <Block title="엔비디아">{ticket('buy', undefined, undefined, nvidia)}</Block>
      <Block title="Arena 주문 확인 창 (원화로 달러 종목 예약)" className="w-[420px]"><ToastProvider><FxReview /></ToastProvider></Block>
    </div>
    <h2 className="mt-12 text-base font-bold">휴대폰 (390px)</h2>
    <div className="mt-4 flex flex-wrap gap-10">{(['buy', 'sell'] as const).map(side => <Block key={side} title={side === 'buy' ? '휴대폰 매수' : '휴대폰 매도'}>
      <iframe className="rounded-2xl border border-(--ob-border)" title={side === 'buy' ? '휴대폰 매수' : '휴대폰 매도'} src={`?phone=${side}`} width="390" height="800" /></Block>)}</div>
  </div></Shell>
}
