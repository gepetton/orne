import base from './auth.config'
export default { ...base, testMatch: ['admin-api.spec.ts', 'admin-monthly.spec.ts'], workers: 1 }
