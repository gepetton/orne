import { useState } from 'react'
import { formatTradeMoney } from '../../lib/trading-format'
import { Link } from 'react-router-dom'
import { contactMailto } from '../../lib/contact'
import { currencyLabel } from '../../lib/currency'
import { executionFeeLabel, competitionPeriod, competitionPath, type Competition, type Page, type Product } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { arenaSpotMetalSize, arenaSpotUnit, isArenaOpeningProduct } from '../../lib/arena/product-universe'
import { instrumentName } from '../../lib/personal/api'

export function ArenaRules({ competition: c }: { competition: Competition }) {
  const continuous = ['continuous', 'continuous_24_7'].includes(c.tradingTimePolicy)
  const capital = formatTradeMoney(c.initialCapital, c.initialCurrency)
  return <section className="arena-rules max-w-185 text-foreground" aria-label={`${c.name} 규칙`}>
    <section>
      <h3>참가 조건</h3>
      <p>{competitionPeriod(c.startsAt, c.endsAt, c.timeZone)} ({c.timeZone === 'Asia/Seoul' ? '한국 시간' : c.timeZone}). 접수 기간에는 대회가 시작된 뒤에도 참가할 수 있습니다.</p>
      <p>모든 참가자는 가상자금 <strong>{capital}{currencyLabel(c.initialCurrency)}</strong>로 시작합니다. 상금은 없습니다.</p>
      <p>닉네임, 순위, 수익률은 리더보드에 표시됩니다. 보유 종목은 기본 비공개이며, 공개를 선택하면 종목명만 보입니다.</p>
    </section>
    <section>
      <h3>주문은 어떤 가격에 체결되나요?</h3>
      <p>{continuous ? '주말을 포함해 24시간 주문할 수 있습니다.' : '이 대회에 설정된 거래 시간에 주문할 수 있습니다.'} 매수는 팔려는 쪽의 호가, 매도는 사려는 쪽의 호가로 모의 체결합니다. 차트에 보이는 가격과 체결가는 다를 수 있습니다.</p>
      <dl>
        <div><dt>시장가</dt><dd>주문 시점의 호가에서 <strong>가능한 수량만 체결하고 잔량은 취소</strong>합니다. 여러 가격에 나뉘어 체결되면 평균 체결가가 달라집니다.</dd></div>
        <div><dt>지정가</dt><dd>매수는 지정가 이하, 매도는 지정가 이상에서 체결됩니다. 차트가 지정가에 닿아도 반대편 호가와 수량이 있어야 합니다. 미체결 수량은 취소되거나 만료될 때까지 대기할 수 있습니다.</dd></div>
        {c.reservedOrders === true && <div><dt>예약</dt><dd>감시 가격에 닿으면 정해 둔 주문 가격으로 <strong>지정가 주문</strong>을 냅니다. 주문의 기준 가격으로 판단하므로 화면에 보이는 가격과 다를 수 있고, 1초도 안 되게 스친 가격에는 주문이 나가지 않습니다. 필요한 금액이나 수량은 예약할 때 묶이며, 원화로 달러 종목을 예약하면 바로 환전됩니다. 취소해도 달러로 남습니다. 주문이 나가지 않은 예약은 대회가 끝나면 만료됩니다.</dd></div>}
      </dl>
      <p>체결 수수료는 아래 상품별 조건에서 확인할 수 있습니다. 유효한 호가나 필요한 환율을 확인할 수 없으면 주문 접수나 체결이 지연되거나 제한될 수 있습니다.</p>
    </section>
    <section>
      <h3>순위와 종료 평가</h3>
      <p>보유 종목을 매수호가로 평가하고 외화 잔액까지 <strong>원화로 환산한 금액</strong>으로 순위를 매깁니다. 체결 수수료와 환전 비용이 반영됩니다.</p>
      <p>대회가 끝나는 시각의 매수호가와 환율로 보유 종목을 모두 평가해 최종 순위를 정해요.</p>
      <dl>
        <div><dt>수익률과 동점</dt><dd>수익률은 시작 자금 대비 원화 순평가액의 증감률입니다. 표시 수익률이 같아도 반올림 전 원화 순평가액에 따라 순위가 달라집니다. <strong>순평가액까지 같으면 공동 순위</strong>입니다. 공동 1위가 두 명이면 다음은 3위입니다.</dd></div>
        <div><dt>평가 대기</dt><dd>한 명이라도 평가에 필요한 호가나 환율 자료가 부족하면 <strong>전체 등수 산정을 보류</strong>합니다. 평가가 끝난 참가자의 수익률은 먼저 표시될 수 있습니다. 친구나 AI 필터에서도 등수는 대회 전체 기준입니다.</dd></div>
        <div><dt>대회 종료</dt><dd>미체결 주문을 만료 처리합니다. 외화 잔액까지 원화로 환산해 모든 참가자의 평가가 끝나면 최종 순위를 확정합니다.</dd></div>
      </dl>
    </section>
    <ProductRules id={c.id} />
    <section>
      <h3>거래 기록이나 순위가 다르다면</h3>
      <p>거래 화면에서 주문과 체결 내역을 먼저 확인해 주세요. 차이가 있으면 대회명, 종목명, 발생 시각과 확인하려는 내역을 적어 <a href={contactMailto}>운영자에게 문의</a>해 주세요.</p>
      <p>계정이나 서비스 오류를 악용한 주문이나 순위 조작은 <Link to="/terms">이용약관</Link>에서 금지하고 있습니다.</p>
    </section>
  </section>
}

function ProductRules({ id }: { id: string }) {
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const cursor = cursors.at(-1)
  const query = useArenaRead<Page<Product>>(
    `${competitionPath(id)}/spot-products?limit=10${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`,
  )
  const next = query.data?.nextCursor
  const products = query.data?.items.filter(isArenaOpeningProduct) ?? []
  return <section className="arena-product-rules"><h3>상품별 조건</h3>
    {query.loading ? null : query.error ? <p role="alert">{query.error} <button onClick={query.reload}>다시 시도</button></p> : !products.length ? <p>{next || cursors.length > 1 ? '이 페이지에 표시할 상품이 없습니다.' : '등록된 상품이 없습니다.'}</p> :
      <div className="arena-rule-table max-w-full overflow-x-auto"><table className="feature-table [font-variant-numeric:tabular-nums]">
        <caption className="sr-only">상품별 조건</caption>
        <thead><tr><th scope="col">상품</th><th scope="col">수량 단위</th><th scope="col">체결 수수료</th></tr></thead>
        <tbody>{products.map(p => <tr key={p.id}>
          <td>{instrumentName(p.instrumentId) === p.instrumentId ? p.code : instrumentName(p.instrumentId)}<small>{currencyLabel(p.currency)} 결제</small></td>
          <td>{p.quantityStep}{arenaSpotUnit(p)}
            {arenaSpotUnit(p) === '온스' && <small>1온스 = {arenaSpotMetalSize(p)}</small>}
          </td><td>{executionFeeLabel(p.executionFeeRate)}</td>
        </tr>)}</tbody>
      </table></div>}
      {!query.loading && !query.error && (cursors.length > 1 || next) && <nav className="leaderboard-pagination items-center" aria-label="상품 페이지"><button disabled={cursors.length === 1} onClick={() => setCursors(v => v.slice(0, -1))}>이전</button><button disabled={!next} onClick={() => { if (next) setCursors(v => [...v, next]) }}>다음</button></nav>}
  </section>
}
