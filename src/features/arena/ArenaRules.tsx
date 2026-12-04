import { useState } from 'react'
import { formatTradeMoney } from '../../lib/trading-format'
import { Link } from 'react-router-dom'
import { contactMailto } from '../../lib/contact'
import { currencyLabel } from '../../lib/currency'
import { executionFeeLabel, competitionPeriod, competitionPath, type Competition, type Page, type Product } from '../../lib/arena/api'
import { futuresQuantityUnit } from '../../lib/arena/futures'
import { useArenaRead } from '../../lib/arena/use-arena'
import { arenaMetalContractSize, isArenaFuturesOpeningProduct, isArenaOpeningProduct } from '../../lib/arena/product-universe'
import { instrumentName, personalQuantityUnit } from '../../lib/personal/api'

export function ArenaRules({ competition: c }: { competition: Competition }) {
  const continuous = ['continuous', 'continuous_24_7'].includes(c.tradingTimePolicy)
  const capital = formatTradeMoney(c.initialCapital, c.initialCurrency)
  return <section className="arena-rules max-w-185 text-foreground" aria-label={`${c.name} 규칙`}>
    <section>
      <h3>참가 조건</h3>
      <p>{competitionPeriod(c.startsAt, c.endsAt, c.timeZone)} ({c.timeZone === 'Asia/Seoul' ? '한국 시간' : c.timeZone}). 접수 기간에는 대회가 시작된 뒤에도 참가할 수 있습니다.</p>
      <p>모든 참가자는 가상자금 <strong>{capital}{currencyLabel(c.initialCurrency)}</strong>로 시작합니다. 상금은 없습니다.</p>
      <p>닉네임·순위·수익률은 리더보드에 표시됩니다. 보유 종목은 기본 비공개이며, 공개를 선택하면 종목명만 보입니다.</p>
    </section>
    <section>
      <h3>주문은 어떤 가격에 체결되나요?</h3>
      <p>{continuous ? '주말을 포함해 24시간 주문할 수 있습니다.' : '이 대회에 설정된 거래 시간에 주문할 수 있습니다.'} 매수는 팔려는 쪽의 호가, 매도는 사려는 쪽의 호가로 모의 체결합니다. 차트에 보이는 가격과 체결가는 다를 수 있습니다.</p>
      <dl>
        <div><dt>시장가</dt><dd>주문 시점의 호가에서 <strong>가능한 수량만 체결하고 잔량은 취소</strong>합니다. 여러 가격에 나뉘어 체결되면 평균 체결가가 달라집니다.</dd></div>
        <div><dt>지정가</dt><dd>매수는 지정가 이하, 매도는 지정가 이상에서 체결됩니다. 차트가 지정가에 닿아도 반대편 호가와 수량이 있어야 합니다. 미체결 수량은 취소·만료될 때까지 대기할 수 있습니다.</dd></div>
        <div><dt>조건 주문</dt><dd>설정한 가격은 주문을 발동시키는 기준입니다. 가격이 급변하거나 호가 수량이 부족하면 체결 가격과 수량이 달라질 수 있습니다.</dd></div>
      </dl>
      <p>체결 수수료는 아래 상품별 조건에서 확인할 수 있습니다. 체결 수수료가 없어도 선물 펀딩비와 강제청산 수수료는 별도로 계산합니다. 유효한 호가나 필요한 환율을 확인할 수 없으면 주문 접수나 체결이 지연되거나 제한될 수 있습니다.</p>
    </section>
    <section>
      <h3>선물 펀딩비와 강제청산</h3>
      <p>레버리지를 높이면 같은 증거금으로 더 큰 포지션을 보유해 가격 변동에 따른 손익이 커집니다. 무기한 선물은 정산 시점에 포지션을 보유하면 펀딩비가 발생할 수 있습니다. 상품과 회차마다 정산 시각과 확정 펀딩률이 다를 수 있습니다.</p>
      <dl>
        <div><dt>누가 부담하나요?</dt><dd><ul className="funding-directions">
          <li>펀딩률이 양수면 <strong>롱이 지급</strong>하고 숏이 받습니다.</li>
          <li>펀딩률이 음수면 <strong>숏이 지급</strong>하고 롱이 받습니다.</li>
        </ul><p>지급액은 해당 포지션의 격리증거금에서 빠지고, 수취액은 그 증거금에 더해집니다.</p></dd></div>
        <div><dt>얼마인가요?</dt><dd><strong>정산 직전 보유 수량 × 당시 최우선 매수호가 × 확정 펀딩률</strong>로 계산합니다. 해당 시각에 새로 연 수량은 다음 회차부터 대상이 됩니다.<p>예를 들어 정산 기준 포지션 금액이 100만 원이고 확정 펀딩률이 +0.0100%라면, 그 회차에 롱은 100원을 내고 숏은 100원을 받습니다.</p></dd></div>
        <div><dt>언제 청산되나요?</dt><dd>가격 손익을 반영한 격리증거금 평가액이 <strong>유지증거금과 예상 청산 수수료의 합 이하</strong>가 되면 강제청산 대상입니다. 가격이 그대로여도 펀딩비 지급으로 기준에 닿을 수 있습니다.<p>거래 화면의 ‘포지션 관리’에서 펀딩 내역과 실제 반영액을 확인할 수 있습니다.</p></dd></div>
      </dl>
    </section>
    <section>
      <h3>순위와 종료 정산</h3>
      <p>일반매매 보유분을 팔고 선물 포지션을 모두 종료한 뒤 <strong>원화로 환산할 때 남는 금액</strong>으로 순위를 매깁니다. 체결·종료 수수료와 환전 비용이 반영됩니다.</p>
      <dl>
        <div><dt>수익률과 동점</dt><dd>수익률은 시작 자금 대비 원화 순평가액의 증감률입니다. 표시 수익률이 같아도 반올림 전 원화 순평가액에 따라 순위가 달라집니다. <strong>순평가액까지 같으면 공동 순위</strong>입니다. 공동 1위가 두 명이면 다음은 3위입니다.</dd></div>
        <div><dt>평가 대기</dt><dd>한 명이라도 평가에 필요한 호가·환율·펀딩 자료가 부족하면 <strong>전체 등수 산정을 보류</strong>합니다. 평가가 끝난 참가자의 수익률은 먼저 표시될 수 있습니다. 친구·AI 필터에서도 등수는 대회 전체 기준입니다.</dd></div>
        <div><dt>대회 종료</dt><dd>미체결 주문을 만료 처리하고 종료 시각 기준으로 보유 종목과 선물 포지션을 정산합니다. 외화 잔액까지 원화로 환산해 모든 참가자의 정산이 끝나면 최종 순위를 확정합니다.</dd></div>
      </dl>
    </section>
    <ProductRules id={c.id} leverage={false} />
    <ProductRules id={c.id} leverage />
    <section>
      <h3>거래 기록이나 순위가 다르다면</h3>
      <p>거래 화면에서 주문·체결 내역과 펀딩 내역을 먼저 확인해 주세요. 차이가 있으면 대회명, 종목명, 발생 시각과 확인하려는 내역을 적어 <a href={contactMailto}>운영자에게 문의</a>해 주세요.</p>
      <p>계정이나 서비스 오류를 악용한 주문·순위 조작은 <Link to="/terms">이용약관</Link>에서 금지하고 있습니다.</p>
    </section>
  </section>
}

function ProductRules({ id, leverage }: { id: string; leverage: boolean }) {
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const cursor = cursors.at(-1)
  const query = useArenaRead<Page<Product & { totalLiquidationFeeRate?: string | null }>>(
    `${competitionPath(id)}/${leverage ? 'leverage' : 'spot'}-products?limit=10${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`,
  )
  const title = leverage ? '선물 상품별 조건' : '일반매매 상품별 조건'
  const next = query.data?.nextCursor
  const products = query.data?.items.filter(leverage ? isArenaFuturesOpeningProduct : isArenaOpeningProduct) ?? []
  return <section className="arena-product-rules"><h3>{title}</h3>
    {query.loading ? null : query.error ? <p role="alert">{query.error} <button onClick={query.reload}>다시 시도</button></p> : !products.length ? <p>{next || cursors.length > 1 ? '이 페이지에 표시할 상품이 없습니다.' : '등록된 상품이 없습니다.'}</p> :
      <div className="arena-rule-table max-w-full overflow-x-auto"><table className="feature-table [font-variant-numeric:tabular-nums]">
        <caption className="sr-only">{title}</caption>
        <thead><tr><th scope="col">상품</th><th scope="col">수량 단위</th><th scope="col">체결 수수료</th>{leverage && <><th scope="col">최대 배수</th><th scope="col">강제청산 수수료</th></>}</tr></thead>
        <tbody>{products.map(p => <tr key={p.id}>
          <td>{instrumentName(p.instrumentId) === p.instrumentId ? p.code : instrumentName(p.instrumentId)}<small>{currencyLabel(p.currency)} 결제</small></td>
          <td>{p.quantityStep}{leverage ? futuresQuantityUnit(p.unit) : personalQuantityUnit(p)}
            {leverage && arenaMetalContractSize(p) && <small>1계약 = {arenaMetalContractSize(p)}</small>}
          </td><td>{executionFeeLabel(p.executionFeeRate)}</td>
          {leverage && <><td>{p.maxLeverage == null ? '—' : `${p.maxLeverage}배`}</td><td>{executionFeeLabel(p.totalLiquidationFeeRate)}</td></>}
        </tr>)}</tbody>
      </table></div>}
      {!query.loading && !query.error && (cursors.length > 1 || next) && <nav className="leaderboard-pagination items-center" aria-label={leverage ? '선물 상품 페이지' : '일반 상품 페이지'}><button disabled={cursors.length === 1} onClick={() => setCursors(v => v.slice(0, -1))}>이전</button><button disabled={!next} onClick={() => { if (next) setCursors(v => [...v, next]) }}>다음</button></nav>}
  </section>
}
