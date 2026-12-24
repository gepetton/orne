import base from './auth.config'
export default { ...base, testMatch: ['arena-api.spec.ts', 'arena-trading.spec.ts', 'arena-fx.spec.ts', 'arena-spot-only.spec.ts'], workers: 1 }
