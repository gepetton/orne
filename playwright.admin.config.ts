import base from './playwright.auth.config'
export default { ...base, testMatch: ['admin-api.spec.ts', 'admin-finance.spec.ts'], workers: 1 }
