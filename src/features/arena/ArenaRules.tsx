import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { contactMailto } from '../../lib/contact'
import { capitalLabel } from '../../lib/currency'
import { competitionPath, type Competition, type Product } from '../../lib/arena/api'
import { useArenaRead } from '../../lib/arena/use-arena'
import { HomeAssetIcon } from '../market/HomeAssetIcon'
import { feeSummary, productGroups, readProducts } from './arena-rule-products'

/** A time of the contest in its own time zone. Midnight at its end is 24:00 of the last day. */
function moment(value: string, timeZone: string, ending = false) {
  const time = Date.parse(value)
  const day = new Intl.DateTimeFormat('ko-KR', { timeZone, month: 'long', day: 'numeric' }), clock = new Intl.DateTimeFormat('ko-KR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const midnight = ending && day.format(time) !== day.format(time - 1)
  return { day: day.format(midnight ? time - 1 : time), clock: midnight ? '24:00' : clock.format(time) }
}

export function ArenaRules({ competition: c }: { competition: Competition }) {
  const products = useArenaRead<Product[]>(`${competitionPath(c.id)}/spot-products`, false, 0, false, 0, readProducts)
  const [opened] = useState(Date.now)
  const over = c.status === 'finished' || opened >= Date.parse(c.endsAt)
  const starts = moment(c.startsAt, c.timeZone), ends = moment(c.endsAt, c.timeZone, true)
  const continuous = ['continuous', 'continuous_24_7'].includes(c.tradingTimePolicy), reserved = c.reservedOrders === true
  const fee = feeSummary(products.data), none = over ? '없었습니다' : '없습니다'
  return <section className="arena-rules min-w-0 pt-2 text-[15px]/[1.6] break-keep text-foreground [&_p]:max-w-160 [&_p]:text-pretty" aria-label={`${c.name} 규칙`}>
    <p className="pb-7 text-[20px]/[1.6]">가상자금 <strong className="font-bold">{capitalLabel(c.initialCapital, c.initialCurrency)}</strong>으로 시작해 {starts.day}부터 {ends.day}까지 수익률을 {over ? '겨뤘습니다' : '겨룹니다'}. {continuous ? <>주말에도 <strong className="font-bold">24시간</strong></> : '정해진 거래 시간에'} 주문할 수 {over ? '있었고' : '있고'}, {fee === '없음' ? `수수료와 상금은 ${none}` : `${!fee ? '' : fee.endsWith('%') ? `체결 수수료는 ${fee}, ` : '체결 수수료는 종목마다 다르며 '}상금은 ${none}`}.</p>
    <Part title="참가">
      <p>접수 기간이면 대회가 시작된 뒤에도 참가할 수 있습니다.</p>
      <p>리더보드에는 닉네임, 순위, 수익률이 표시됩니다. 보유 종목은 기본 비공개이고, 공개를 선택해도 종목명만 보입니다.</p>
    </Part>
    <Part title="주문과 체결" long>
      <p>살 때는 파는 호가, 팔 때는 사는 호가로 모의 체결합니다. 사는 호가가 100원, 파는 호가가 101원이면 살&nbsp;때&nbsp;101원, 팔&nbsp;때&nbsp;100원입니다. 차트에 보이는 가격과는 다를 수 있습니다.</p>
      <dl className="mt-0.5 mb-0 grid gap-y-3">
        <Term name="시장가">지금 나와 있는 호가에서 가능한 수량만 체결하고, 잔량은 취소합니다. 여러 가격에 나뉘어 체결되면 평균 체결가가 달라집니다.</Term>
        <Term name="지정가">살 때는 정한 가격 이하, 팔 때는 그 이상에서만 체결됩니다. 차트가 그 가격에 닿아도 반대편 호가와 수량이 있어야 합니다. 남은 수량은 취소되거나 만료될 때까지 대기할 수 있습니다.</Term>
        {reserved && <Term name="예약">감시 가격에 닿으면 정해 둔 가격으로 지정가 주문을 냅니다. 주문의 기준 가격으로 판단하므로 화면에 보이는 가격과 다를 수 있고, 1초도 안 되게 스친 가격에는 나가지 않습니다. 필요한 금액이나 수량은 예약할 때 묶입니다. 원화로 달러 종목을 예약하면 바로 환전되고, 취소해도 달러로 남습니다.</Term>}
      </dl>
      <p>유효한 호가나 필요한 환율을 확인할 수 없으면 주문 접수나 체결이 늦어지거나 제한될 수 있습니다.</p>
    </Part>
    <Part title="순위" long>
      <p>보유 종목과 현금을 모두 원화로 환산한 금액으로 매깁니다. 보유 종목은 사는 호가(매수호가)로 계산하며, 수익률은 시작 자금 대비 이 금액의 증감률입니다. 친구나 AI만 골라 봐도 등수는 대회 전체 기준입니다.</p>
      <dl className="mt-0.5 mb-0 grid gap-y-3">
        <Term name="동점">표시된 수익률이 같아도 반올림 전 금액이 다르면 순위가 갈립니다. 금액까지 같으면 공동 순위입니다. 공동 1위가 두 명이면 다음은 3위입니다.</Term>
        <Term name="평가 대기">한 명이라도 평가에 필요한 호가나 환율 자료가 부족하면 전체 등수를 보류합니다. 평가가 끝난 참가자의 수익률은 먼저 보일 수 있습니다.</Term>
        <Term name="환전">수수료는 없습니다. 환전할 때와 평가할 때의 환율이 다르면 그 차이만큼 손익이 생깁니다.{fee !== '없음' && ' 체결 수수료가 있는 종목은 그 수수료도 손익에 반영됩니다.'}</Term>
      </dl>
    </Part>
    <Part title="대회 종료">
      <p>{ends.day} {ends.clock}{c.timeZone === 'Asia/Seoul' ? '(한국 시간)' : `(${c.timeZone})`}에 {over ? '끝났습니다' : '끝납니다'}. 그 시각의 매수호가와 환율로 보유 종목과 남은 외화를 원화로 평가하고, 모든 참가자의 평가가 끝나면 최종 순위를 확정합니다.</p>
      <p>체결되지 않은 주문{reserved && '과 나가지 않은 예약'}은 만료됩니다.</p>
    </Part>
    <Part title="거래 종목" aside={products.data?.length ? `${products.data.length}개` : undefined} long>
      {products.error ? <p role="alert">{products.error} <button type="button" className="cursor-pointer font-semibold underline underline-offset-3" onClick={products.reload}>다시 시도</button></p>
        : products.data ? <Products items={products.data} /> : <div className="h-70" />}
    </Part>
    <div className={`${columns} border-t border-(--card-line) pt-5`}><p className="text-[13px]/[1.6] text-muted md:col-start-2 [&_a]:font-semibold [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-3">기록이나 순위가 다르면 거래 화면의 주문과 체결 내역을 먼저 확인하고, 대회명, 종목명, 발생 시각을 적어 <a href={contactMailto}>운영자에게 문의</a>해 주세요. 계정이나 서비스 오류를 악용한 주문과 순위 조작은 <Link to="/terms">이용약관</Link>에서 금지합니다.</p></div>
  </section>
}

const columns = 'grid md:grid-cols-[180px_minmax(0,640px)] md:gap-x-10'
/** The title stays while the text beside it is read. A section with little to say takes less room. */
function Part({ title, aside, long = false, children }: { title: string; aside?: string; long?: boolean; children: ReactNode }) {
  return <section className={`${columns} gap-y-2.5 border-t border-(--card-line) ${long ? 'pt-6 pb-7' : 'pt-5 pb-5'}`} aria-label={title}>
    <h3 className="self-start text-[20px]/[1.3] font-bold md:sticky md:top-[calc(var(--ob-header)+20px)]">{title}{aside && <span className="ml-2 text-[13px] font-normal text-muted">{aside}</span>}</h3>
    <div className={`grid min-w-0 ${long ? 'gap-y-3' : 'gap-y-1.5'}`}>{children}</div>
  </section>
}
const named = 'grid gap-x-4 sm:grid-cols-[72px_minmax(0,1fr)]'
function Term({ name, children }: { name: string; children: ReactNode }) {
  return <div className={`${named} border-0 p-0 text-[15px]/[1.6]`}><dt className="font-semibold text-foreground">{name}</dt><dd className="text-left text-pretty text-foreground">{children}</dd></div>
}
function Products({ items }: { items: Product[] }) {
  if (!items.length) return <p>등록된 상품이 없습니다.</p>
  const { step, fee, sameFee, same, groups } = productGroups(items)
  return <>
    <p>{step} 단위로 주문합니다.{!sameFee && ` 체결 수수료는 ${fee === '없음' ? '없습니다' : `${fee}입니다`}.`}{!same && ` ${sameFee ? '단위가 ' : ''}다른 종목은 이름 옆에 적었습니다.`}</p>
    {groups.map(({ name, settled, ounce, products }) => <section key={name} className={named} aria-label={`${name} 종목`}>
      <h4 className="pt-1 text-[15px]/6 font-semibold">{name}{settled && <small className="ml-2 text-[13px]/5 font-normal text-muted sm:ml-0 sm:block">{settled}</small>}</h4>
      <ul className="grid grid-cols-2 gap-x-2 sm:grid-cols-4">{products.map(({ id, title, icon, own }) => <li key={id} className="flex h-8 min-w-0 items-center gap-2 [&_.home-asset-icon]:size-6 [&_.home-asset-icon]:flex-none">
        <HomeAssetIcon symbol={icon} size={24} /><span className="truncate" title={title}>{title}</span>{own && <small className="flex-none text-[13px] text-muted">{own}</small>}
      </li>)}{ounce && <li className="flex h-8 items-center text-[13px] text-muted">{ounce}</li>}</ul>
    </section>)}
  </>
}
