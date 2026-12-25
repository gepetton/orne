import { useEffect, useState } from 'react'
import { readAppliedFx, type AppliedFxSnapshot } from '../../lib/market/applied-fx'
import { liveNumber, oxrPricingMethod, type LiveQuote } from '../../lib/market/api'
import { bitgetSource } from '../../lib/market/bitget-equities'
import { QuoteSkeleton } from '../../shared/ui/QuoteSkeleton'

const observationTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function formatRate(rate: string) {
  const [integer, fraction] = rate.split('.')
  if (!integer) return '—'
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? `.${fraction}` : '')
}

const kst = (time: string) => <time dateTime={time}>{observationTime.format(new Date(time))} KST</time>

/** What a won price with `pricing` was made of. A conversion this screen does not know shows only its times. */
export function PricingDetails({ quote, bitget = false }: { quote: LiveQuote; bitget?: boolean }) {
  const { pricing, asOf } = quote
  if (!pricing || quote.value === null) return null
  const oxr = pricing.method === oxrPricingMethod
  return <section className="applied-fx-details mt-3 pt-2.5 [border-top:1px_solid_var(--ob-line)]" aria-label="원화 추정가 산식">
    <h3>원화 추정가 산식</h3>
    {oxr && <p>{bitget ? bitgetSource : '바이낸스 주식 무기한선물'} 가격 × 바이낸스 USDT/USD × Open Exchange Rates USD/KRW (시간당)</p>}
    <dl>
      {asOf && <div><dt>종목 관측</dt><dd>{kst(asOf)}</dd></div>}
      {oxr && pricing.fxPublishedAt && <div><dt>환율 게시</dt><dd>{kst(pricing.fxPublishedAt)}</dd></div>}
      {pricing.baseline && pricing.closesAt && <>
        <div><dt>마감 기준가</dt><dd>{liveNumber(pricing.baseline, 0)}원</dd></div>
        <div><dt>마감 시각</dt><dd>{kst(pricing.closesAt)}</dd></div>
      </>}
    </dl>
  </section>
}

export function AppliedFxDetails({ id, blocked }: { id: string; blocked: boolean }) {
  const [snapshot, setSnapshot] = useState<AppliedFxSnapshot | null>()
  const [revoked, setRevoked] = useState(blocked)
  // A blocked observation invalidates this open guide until the next explicit lookup.
  if (blocked && !revoked) setRevoked(true)
  useEffect(() => {
    if (revoked) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let expires = Infinity
    const checkExpiry = () => { if (Date.now() >= expires) setSnapshot(null) }
    document.addEventListener('visibilitychange', checkExpiry)
    // Coalesce the dev-mode effect replay and a guide closed before the next event loop.
    const start = setTimeout(() => {
      readAppliedFx(id, controller.signal).then(result => {
        if (controller.signal.aborted) return
        if (result?.expiresAt) {
          expires = Date.parse(result.expiresAt)
          if (!(expires > Date.now())) { setSnapshot(null); return }
          timer = setTimeout(checkExpiry, expires - Date.now())
        }
        setSnapshot(result)
      }).catch(() => { if (!controller.signal.aborted) setSnapshot(null) })
    }, 0)
    return () => {
      controller.abort()
      clearTimeout(start)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [id, revoked])

  const visible = blocked || revoked ? null : snapshot
  return <section className="applied-fx-details mt-3 pt-2.5 [border-top:1px_solid_var(--ob-line)]" aria-label="적용 환율">
    <h3>적용 환율 · 업비트 USDT/KRW</h3>
    {visible === undefined ? <QuoteSkeleton status="loading" compact /> : visible === null ? <p>미제공</p> : <>
      <strong className="numerals">{visible.rate === null ? '미제공' : `1 USDT = ${formatRate(visible.rate)}원`}</strong>
      <dl>
        <div><dt>{visible.delayed ? '관측 가격 (지연)' : '관측 가격'}</dt><dd>{liveNumber(visible.price, 0)}원</dd></div>
        <div><dt>환율 관측 시각</dt><dd>{visible.sourceAt
          ? <time dateTime={visible.sourceAt}>{observationTime.format(new Date(visible.sourceAt))} KST</time>
          : '미제공'}</dd></div>
      </dl>
    </>}
  </section>
}
