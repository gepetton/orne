import base from './playwright.auth.config'
export default { ...base, testMatch: 'maintenance.spec.ts', workers: 1, webServer: { ...base.webServer, env: { ...base.webServer.env, VITE_MAINTENANCE_CHECK: 'true' } } }
