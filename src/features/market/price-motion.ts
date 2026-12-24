/**
 * Phone list and card prices change at once, without rolling, and colour only the changed tail of
 * the number for `digitsFlashMs` before dropping it in one step. PC and the detail page's large
 * price keep rolling.
 */
export const digitsFlashMs = 800

/** One shared observer tells each price whether it is on screen; off-screen prices change without effects. */
const onScreenListeners = new WeakMap<Element, (visible: boolean) => void>()
let observer: IntersectionObserver | undefined
export function watchOnScreen(element: Element, listener: (visible: boolean) => void) {
  if (typeof IntersectionObserver !== 'function') return () => {}
  observer ??= new IntersectionObserver(entries => entries.forEach(entry => onScreenListeners.get(entry.target)?.(entry.isIntersecting)))
  onScreenListeners.set(element, listener)
  observer.observe(element)
  return () => { observer?.unobserve(element); onScreenListeners.delete(element) }
}
