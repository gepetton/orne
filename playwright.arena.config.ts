import base from './playwright.auth.config'
export default { ...base, testMatch: ['arena-api.spec.ts', 'arena-trading.spec.ts', 'arena-fx.spec.ts', 'arena-futures.spec.ts', 'arena-exits.spec.ts'], workers: 1 }
