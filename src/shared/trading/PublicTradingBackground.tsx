import { HomeAssetIcon } from '../../features/market/HomeAssetIcon'
import { detailAssets } from '../../lib/detail-assets'
import { MarketDataProvider } from '../../lib/market/context'
import LiveAssetDetail from '../../features/market/LiveAssetDetail'
import { LiveMarketQuote } from '../../features/market/LiveMarketQuote'
import './trading-terminal.css'

const assets = ['demo-smsn-usdc', 'demo-sk-hynix', 'demo-koru-usd', 'demo-soxl-usd']
  .flatMap(id => detailAssets.filter(asset => asset.id === id))

/** Guest market surface: public quotes/candles only; no account or executable order ticket. */
export function PublicTradingBackground() {
  return <div className="feature-page trading-terminal-page personal-trading-page w-full"><MarketDataProvider ids={assets.map(asset => asset.id)} marketDisplay>
    <div className="terminal-workspace">
      <aside className="terminal-market min-w-0 self-stretch"><div className="terminal-market-label items-center text-(--terminal-muted)">종목</div><ul className="terminal-instruments">
        {assets.map(asset => <li key={asset.id}><button type="button" tabIndex={-1}><HomeAssetIcon symbol={asset.icon} label={asset.name.ko} /><span className="terminal-instrument-name min-w-0">{asset.name.ko}</span><LiveMarketQuote id={asset.id} compact /></button></li>)}
      </ul></aside>
      <div className="guest-trading-market min-w-0">{assets[0] && <LiveAssetDetail asset={assets[0]} />}</div>
      <aside className="guest-trading-order"><h2>주문</h2><div className="feature-segment mb-6 [background:var(--ob-feature-well)]"><button disabled>매수</button><button disabled>매도</button></div>
        <label>주문 방법<input disabled value="시장가" readOnly /></label>
        <label>수량<input disabled placeholder="수량 입력" /></label>
        <button className="feature-button primary w-full whitespace-nowrap" disabled>로그인 후 주문</button>
      </aside>
    </div>
  </MarketDataProvider></div>
}
