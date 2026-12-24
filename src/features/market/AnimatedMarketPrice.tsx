import { useEffect, useRef, useState } from 'react'
import NumberFlow from '@number-flow/react'
import Decimal from 'decimal.js'
import { usePhoneLayout } from '../../shared/trading/use-mobile-market'
import { digitsFlashMs, watchOnScreen } from './price-motion'
import { changedFrom } from '../../lib/market/changed-digits'

const formats = {
  0: { minimumFractionDigits: 0, maximumFractionDigits: 0 },
  2: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  3: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
}
const rollTiming = { duration: 400, easing: 'cubic-bezier(.22,1,.36,1)' }
const fadeTiming = { duration: 150, easing: 'ease-out' }

/** `list` marks a list or card price; on a phone it changes without rolling and marks only the changed digits (see price-motion). */
export function AnimatedMarketPrice({ value, decimals, animated = true, list = false }: { value: string; decimals: keyof typeof formats; animated?: boolean; list?: boolean }) {
  // Match the existing displayed precision, so invisible fractional changes don't animate.
  const displayed = Number(new Decimal(value).toFixed(decimals))
  const format = formats[decimals]
  const previous = useRef(displayed)
  const element = useRef<HTMLSpanElement>(null)
  const [onScreen, setOnScreen] = useState(true)
  const phone = usePhoneLayout()
  const digits = list && phone
  const text = displayed.toLocaleString('ko-KR', format)
  // Phone list and card prices: the tail that differs from the number shown just before, with its direction.
  const [mark, setMark] = useState({ value: displayed, text, from: -1, up: true })
  if (mark.value !== displayed) setMark({ value: displayed, text, from: effects(animated, onScreen) && digits ? changedFrom(mark.text, text) : -1, up: displayed > mark.value })
  useEffect(() => {
    if (mark.from < 0) return
    const timer = setTimeout(() => setMark(current => current === mark ? { ...current, from: -1 } : current), digitsFlashMs)
    return () => clearTimeout(timer)
  }, [mark])
  useEffect(() => element.current ? watchOnScreen(element.current, setOnScreen) : undefined, [])
  const showEffects = effects(animated, onScreen)
  const roll = showEffects && !digits

  useEffect(() => {
    const direction = Math.sign(displayed - previous.current)
    previous.current = displayed
    const node = element.current
    if (!node || !direction || !showEffects) return
    node.dataset.priceDirection = direction > 0 ? 'up' : 'down'
    if (digits) {
      // The changed digits carry the colour (see the render); this only marks the direction.
      const timer = setTimeout(() => { delete node.dataset.priceDirection }, digitsFlashMs)
      return () => { clearTimeout(timer); delete node.dataset.priceDirection }
    }
    const style = getComputedStyle(node)
    const restingColor = style.color
    const color = style.getPropertyValue(direction > 0 ? '--ob-market-up' : '--ob-market-down').trim()
    const animation = node.animate([
      { color, offset: 0 }, { color, offset: .5 }, { color: restingColor, offset: 1 },
    ], { duration: 800, easing: 'ease-out' })
    animation.onfinish = () => { delete node.dataset.priceDirection }
    return () => { animation.cancel(); delete node.dataset.priceDirection }
  }, [displayed, showEffects, digits])

  const marked = mark.value === displayed && mark.from >= 0 ? mark.from : -1
  return <span ref={element} className="inline-block whitespace-nowrap tabular-nums" data-price-value={displayed}>
    {digits ? <span role="img" aria-label={text}>
      <span aria-hidden="true">{marked < 0 ? text : <>{text.slice(0, marked)}<span data-changed-digits="" style={{ color: `var(${mark.up ? '--ob-market-up' : '--ob-market-down'})` }}>{text.slice(marked)}</span></>}</span>
    </span> : <NumberFlow value={displayed} locales="ko-KR" format={format} role="img" aria-label={displayed.toLocaleString('ko-KR', format)}
      className="[&::part(digit)]:w-[1ch] [&::part(digit)]:text-center"
      transformTiming={rollTiming} spinTiming={rollTiming} opacityTiming={fadeTiming}
      animated={roll} respectMotionPreference isolate />}
  </span>
}

const effects = (animated: boolean, onScreen: boolean) => animated && onScreen
