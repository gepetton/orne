import { lazy, Suspense, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { marketPageAssets } from '../../lib/detail-assets'
import { marketBinding } from '../../lib/market/api'
import { isPersonalTradingProduct, personalAsset, sortTradingProducts } from '../../lib/personal/api'
import { devExamples, useDevExample } from '../../lib/use-dev-example'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { TradingNews } from '../../shared/trading/TradingNews'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'
import { PersonalAccountCard } from './PersonalAccountCard'
import { PriceInput } from '../../shared/trading/PriceInput'
import { QuantityInput } from '../../shared/trading/QuantityInput'
import type { OrderMethod } from '../../lib/trading/reserved-order'
import { OrderMethodTabs, OrderSides } from '../../shared/trading/ReservedOrderFields'
import type { TicketHistory } from '../../shared/trading/OrderHistoryPanel'
import { MobileOrderDock, MobileOrderSheet } from '../../shared/trading/MobileOrderFlow'
import { useMobileMarket, usePhoneLayout, type OrderSide } from '../../shared/trading/use-mobile-market'
import '../../shared/trading/trading-terminal.css'

type GuestProduct = { id: string; code: string; marketId: string; assetId: string; unit: string }

// Guests see the public catalog with public quotes; member products and accounts load only after login.
const guestProducts: GuestProduct[] = sortTradingProducts([...new Map(marketPageAssets.flatMap(asset => {
  const contract = /^binance:([A-Z0-9]+)USDT$/.exec(marketBinding(asset.id)?.instrumentId ?? '')?.[1]
  if (!contract) return []
  const product = { id: `binance-${contract.toLowerCase()}`, code: contract, marketId: `binance-${contract.toLowerCase()}`, assetId: contract.toLowerCase(), unit: 'share' }
  return isPersonalTradingProduct(product) ? [[product.marketId, product] as const] : []
})).values()])

const HoldingExample = import.meta.env.DEV && devExamples ? lazy(() => import('./HoldingExample')) : null
const ReservedExample = import.meta.env.DEV && devExamples ? lazy(() => import('./ReservedExample')) : null
const HistoryExample = import.meta.env.DEV && devExamples ? lazy(() => import('./HistoryExample')) : null

export function GuestPersonalTrading() {
  const [params, setParams] = useSearchParams()
  const phone = usePhoneLayout(), holdingExample = useDevExample('holdings')
  const mobile = useMobileMarket()
  const detail = phone && mobile.market !== null
  const [orderSide, setOrderSide] = useState<OrderSide | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const product = guestProducts.find(item => item.marketId === params.get('market')) ?? guestProducts[0] ?? null
  const choose = (id: string) => setParams(next => { next.set('market', id); return next }, { replace: true, state: { preserveScroll: true } })
  return <section className="arena-terminal" aria-label="개인 모의매매 거래 화면" data-mobile-view={phone ? detail ? 'detail' : 'home' : undefined}>
    {phone && !detail && <PersonalAccountCard>
      <LoginLink className="mobile-account-login">로그인하고 내 계좌 보기<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9.5 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></LoginLink>
    </PersonalAccountCard>}
    <div className="terminal-workspace">
      {!detail && <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={guestProducts} selectedId={phone ? undefined : product?.id} empty
        onSelect={id => phone ? mobile.open(id) : choose(id)}
        top={!phone && holdingExample && HoldingExample && <Suspense fallback={null}><HoldingExample selected={product?.marketId} onChoose={choose} /></Suspense>} /></ErrorBoundary>}
      {(!phone || detail) && <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트">
        <ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} onBack={detail ? mobile.close : undefined} /></ErrorBoundary>
      </section>}
      {!phone && <TradingNews assetId={(product && personalAsset(product))?.id} />}
      {!phone && <GuestOrderTicket key={product?.marketId} product={product} history={{ open: historyOpen, setOpen: setHistoryOpen,
        panel: holdingExample && HistoryExample && product ? <Suspense fallback={null}><HistoryExample marketId={product.marketId} /></Suspense>
          : <p className="py-6 text-center text-[13px] break-keep text-(--terminal-muted)">로그인하면 주문 내역을 볼 수 있어요.</p> }} />}
    </div>
    {detail && <>
      <MobileOrderDock onOrder={setOrderSide} />
      <MobileOrderSheet open={orderSide !== null} title={(product && personalAsset(product)?.name.ko) ?? product?.code ?? '주문'} onClose={() => setOrderSide(null)}>
        {orderSide && <GuestOrderTicket key={`${product?.marketId}:${orderSide}`} product={product} initialSide={orderSide} />}
      </MobileOrderSheet>
    </>}
  </section>
}

/** Same shape as the member ticket; every order action asks for login and never submits. */
function GuestOrderTicket({ product, initialSide = 'buy', history }: { product: GuestProduct | null; initialSide?: OrderSide; history?: TicketHistory }) {
  const [side, setSide] = useState<OrderSide>(initialSide)
  const [quantity, setQuantity] = useState('1'), [price, setPrice] = useState('')
  const [method, setMethod] = useState<OrderMethod>('market'), reservedExample = useDevExample('reserved') && ReservedExample && product
  const type = method === 'reserved' && !reservedExample ? 'limit' : method
  const asset = product && personalAsset(product)
  return <form className="terminal-ticket min-w-0 self-stretch" aria-label="개인 모의매매 주문" onSubmit={event => event.preventDefault()}>
    <div className={`personal-order-scroll side-scroll${history?.open || type === 'reserved' ? ' flex-none!' : ''}`}>
      <div className="terminal-ticket-heading"><h2>주문</h2></div>
      <OrderSides side={side} onChange={setSide} history={history} />
      <OrderMethodTabs value={type} onChange={setMethod} reserved={!!reservedExample} history={history} />
      <div hidden={history?.open || type === 'reserved'}>
        {type === 'limit' && <PriceInput id="guest-limit" currency={asset ? marketBinding(asset.id)?.currency : undefined} value={price} onChange={setPrice} />}
        <QuantityInput id="guest-quantity" value={quantity} onChange={setQuantity} unit="주" />
        <p className="terminal-input-hint break-keep">주문하려면 로그인이 필요해요.</p>
      </div>
    </div>
    {type === 'reserved' && reservedExample && ReservedExample && <Suspense fallback={null}><ReservedExample product={reservedExample} side={side} hidden={history?.open} /></Suspense>}
    {history?.open && history.panel}
    <LoginLink className="terminal-submit flex items-center justify-center" side={side}>{history?.open ? '로그인' : <>로그인하고 {side === 'buy' ? '매수' : '매도'}하기</>}</LoginLink>
  </form>
}

function LoginLink({ className, side, children }: { className: string; side?: 'buy' | 'sell'; children: React.ReactNode }) {
  const { pathname, search } = useLocation()
  return <Link className={className} data-side={side} to="/login" state={{ returnTo: pathname + search }}>{children}</Link>
}
