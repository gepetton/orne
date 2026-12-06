import base from './playwright.auth.config'
// Quote delivery measurement: connections and bytes per screen, with and without the unified stream.
export default { ...base, testMatch: 'stream-measure.spec.ts', workers: 1, retries: 0 }
