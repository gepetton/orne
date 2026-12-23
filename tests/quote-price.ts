import type { Locator } from '@playwright/test'

// The detail price rolls its digits inside a shadow root, so its raw text lists every digit.
// Read the rolling number from its accessible label and keep the surrounding currency text.
export async function quotePriceText(price: Locator) {
  if (await price.count() !== 1) return null
  return price.evaluate(element => {
    const read = (node: Node): string => node instanceof Element && node.localName === 'number-flow-react'
      ? node.getAttribute('aria-label') ?? ''
      : node.nodeType === Node.TEXT_NODE ? node.textContent ?? '' : [...node.childNodes].map(read).join('')
    return read(element).replace(/\s+/g, ' ').trim()
  })
}
