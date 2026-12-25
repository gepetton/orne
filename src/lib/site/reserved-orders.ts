import { siteSwitch } from './shared-status'

/** Shown only when the server both knows reserved orders and has them open; anything else keeps them hidden. */
export function reservedOrdersOpen(status: unknown): boolean {
  const { capabilities, features } = (status ?? {}) as { capabilities?: Record<string, unknown> | null; features?: Record<string, unknown> | null }
  return capabilities?.reservedOrders === 1 && features?.['reserved-orders'] === true
}

/** Rereads while a ticket is on screen, so the operator's switch shows without a reload. */
export const useReservedOrdersOpen = siteSwitch(reservedOrdersOpen)
