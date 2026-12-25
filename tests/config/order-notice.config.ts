import base from './auth.config'
export default { ...base, testMatch: ['order-notice.spec.ts', 'server-fields.spec.ts', 'live-prices.spec.ts', 'reserved-orders.spec.ts', 'domestic-reference.spec.ts', 'bitget-equities.spec.ts'], workers: 2 }
