import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { marketPageAssets } from '../../lib/detail-assets'
import { marketBinding } from '../../lib/market/api'
import { currencyLabel } from '../../lib/currency'
import { isPersonalTradingProduct, personalAsset, sortTradingProducts } from '../../lib/personal/api'
import { ErrorBoundary } from '../../shared/ui/ErrorBoundary'
import { TradingInstrumentList } from '../../shared/trading/TradingInstrumentList'
import { AssetNews } from '../market/AssetNews'
import { TradingMarketAnalysis } from '../../shared/trading/TradingMarketAnalysis'
import { PersonalAccountCard } from './PersonalAccountCard'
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

export function GuestPersonalTrading() {
  const [params, setParams] = useSearchParams()
  const phone = usePhoneLayout()
  const mobile = useMobileMarket()
  const detail = phone && mobile.market !== null
  const [orderSide, setOrderSide] = useState<OrderSide | null>(null)
  const product = guestProducts.find(item => item.marketId === params.get('market')) ?? guestProducts[0] ?? null
  return <section className="arena-terminal" aria-label="개인 모의매매 거래 화면" data-mobile-view={phone ? detail ? 'detail' : 'home' : undefined}>
    {phone && !detail && <PersonalAccountCard>
      <LoginLink className="mobile-account-login">로그인하고 내 계좌 보기<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9.5 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></LoginLink>
    </PersonalAccountCard>}
    <div className="terminal-workspace">
      {!detail && <ErrorBoundary message="거래 종목 시세를 표시할 수 없습니다."><TradingInstrumentList products={guestProducts} selectedId={phone ? undefined : product?.id} empty
        onSelect={id => phone ? mobile.open(id) : setParams(next => { next.set('market', id); return next }, { replace: true, state: { preserveScroll: true } })}>{null}</TradingInstrumentList></ErrorBoundary>}
      {(!phone || detail) && <section className="min-w-0" tabIndex={-1} aria-label="선택한 종목 차트">
        <ErrorBoundary message="시세 분석을 표시할 수 없습니다."><TradingMarketAnalysis product={product} onBack={detail ? mobile.close : undefined} /></ErrorBoundary>
      </section>}
      {!phone && <AssetNews assetId={(product && personalAsset(product))?.id} />}
      {!phone && <GuestOrderTicket key={product?.marketId} product={product} />}
    </div>
    {detail && <>
      <MobileOrderDock onOrder={setOrderSide} />
      <MobileOrderSheet open={orderSide !== null} title={(product && personalAsset(product)?.name.ko) ?? product?.code ?? '주문'} onClose={() => setOrderSide(null)}>
        {orderSide && <GuestOrderTicket key={`${product?.marketId}:${orderSide}`} product={product} initialSide={orderSide} />}
      </MobileOrderSheet>
    </>}
    {!phone && <section className="personal-activity feature-empty flex flex-col items-center gap-4 text-center [background:var(--ob-feature-panel)]" aria-label="보유 및 거래 내역">
      <h2>로그인하면 내 계좌가 보입니다</h2>
      <LoginLink className="feature-button primary whitespace-nowrap">로그인</LoginLink>
    </section>}
  </section>
}

/** Same shape as the member ticket; every order action asks for login and never submits. */
function GuestOrderTicket({ product, initialSide = 'buy' }: { product: GuestProduct | null; initialSide?: OrderSide }) {
  const [side, setSide] = useState<OrderSide>(initialSide)
  const [type, setType] = useState<'market' | 'limit'>('market')
  const asset = product && personalAsset(product)
  const currency = currencyLabel(asset ? marketBinding(asset.id)?.currency : undefined)
  return <form className="terminal-ticket min-w-0 self-stretch" aria-label="개인 모의매매 주문" onSubmit={event => event.preventDefault()}>
    <div className="personal-order-scroll">
      <div className="terminal-ticket-heading"><h2>주문</h2></div>
      <div className="terminal-order-sides [background:var(--ob-feature-well)]" role="group" aria-label="주문 방향">{(['buy', 'sell'] as const).map(value => <button key={value} type="button" data-side={value} aria-pressed={side === value} onClick={() => setSide(value)}>{value === 'buy' ? '매수' : '매도'}</button>)}</div>
      <div className="terminal-order-method" role="group" aria-label="주문방법">{(['market', 'limit'] as const).map(value => <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{value === 'market' ? '시장가' : '지정가'}</button>)}</div>
      {type === 'limit' && <><label className="terminal-quantity-label block" htmlFor="guest-limit">주문가격 ({currency})</label><div className="terminal-quantity"><input id="guest-limit" inputMode="decimal" /></div></>}
      <label className="terminal-quantity-label block" htmlFor="guest-quantity">수량</label>
      <div className="terminal-quantity"><input id="guest-quantity" inputMode="decimal" defaultValue="1" /><span>주</span></div>
      <p className="terminal-input-hint break-keep">주문하려면 로그인이 필요해요.</p>
    </div>
    <LoginLink className="terminal-submit flex items-center justify-center" side={side}>로그인하고 {side === 'buy' ? '매수' : '매도'}하기</LoginLink>
  </form>
}

function LoginLink({ className, side, children }: { className: string; side?: 'buy' | 'sell'; children: React.ReactNode }) {
  const { pathname, search } = useLocation()
  return <Link className={className} data-side={side} to="/login" state={{ returnTo: pathname + search }}>{children}</Link>
}
