import base from './playwright.auth.config'
export default { ...base, testMatch: 'personal-api.spec.ts', workers: 1 }
