import { siteSwitch } from './shared-status'

/** The operator's switch that moves the domestic stocks onto the reference feed. Anything unknown reads as closed. */
export function domesticReferenceOpen(status: unknown): boolean {
  const { capabilities, features } = (status ?? {}) as { capabilities?: Record<string, unknown> | null; features?: Record<string, unknown> | null }
  return capabilities?.domesticReference === 1 && features?.['domestic-reference'] === true
}

/** Rereads every minute while a screen that shows a domestic stock is open. */
export const useDomesticReferenceOpen = siteSwitch(domesticReferenceOpen)
