import { useEffect, useRef } from 'react'
import NumberFlow from '@number-flow/react'
import Decimal from 'decimal.js'

const formats = {
  0: { minimumFractionDigits: 0, maximumFractionDigits: 0 },
  2: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  3: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
}
const rollTiming = { duration: 400, easing: 'cubic-bezier(.22,1,.36,1)' }
const fadeTiming = { duration: 150, easing: 'ease-out' }
const mobileFlashTiming: KeyframeAnimationOptions = { delay: 120, duration: 320, fill: 'backwards', easing: 'ease-out' }

export function AnimatedMarketPrice({ value, decimals, animated = true }: { value: string; decimals: keyof typeof formats; animated?: boolean }) {
  // Match the existing displayed precision, so invisible fractional changes don't animate.
  const displayed = Number(new Decimal(value).toFixed(decimals))
  const format = formats[decimals]
  const previous = useRef(displayed)
  const element = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const direction = Math.sign(displayed - previous.current)
    previous.current = displayed
    const node = element.current
    if (!node || !direction || !animated) return
    const style = getComputedStyle(node)
    const restingColor = style.color
    const color = style.getPropertyValue(direction > 0 ? '--ob-market-up' : '--ob-market-down').trim()
    node.dataset.priceDirection = direction > 0 ? 'up' : 'down'
    const mobileCardPrice = window.matchMedia('(max-width: 767px)').matches
      ? node.closest('.market-featured-item .market-featured-value') : null
    const animation = mobileCardPrice
      ? mobileCardPrice.animate([{ color }, { color: restingColor }], mobileFlashTiming)
      : node.animate([
        { color, offset: 0 }, { color, offset: .5 }, { color: restingColor, offset: 1 },
      ], { duration: 800, easing: 'ease-out' })
    animation.onfinish = () => { delete node.dataset.priceDirection }
    return () => { animation.cancel(); delete node.dataset.priceDirection }
  }, [displayed, animated])

  return <span ref={element} className="inline-block whitespace-nowrap tabular-nums" data-price-value={displayed}>
    <NumberFlow value={displayed} locales="ko-KR" format={format} role="img" aria-label={displayed.toLocaleString('ko-KR', format)}
      className="[&::part(digit)]:w-[1ch] [&::part(digit)]:text-center"
      transformTiming={rollTiming} spinTiming={rollTiming} opacityTiming={fadeTiming}
      animated={animated} respectMotionPreference isolate />
  </span>
}
