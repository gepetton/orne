/**
 * DEVELOPMENT ONLY. A page opened with ?stocks=new shows the stocks the server does not list yet, until it is loaded
 * again. Each borrows the prices of a stock the server has, so the figures are not its own.
 */
const borrowed: Readonly<Record<string, string>> = { micron: 'binance:NVDAUSDT', sandisk: 'binance:AAPLUSDT', intel: 'binance:MSFTUSDT', kioxia: 'binance:AMZNUSDT' }
const shown = import.meta.env.DEV && import.meta.env.MODE !== 'browser-test' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('stocks') === 'new'
export const exampleInstrument = (id: string): string | undefined => shown ? borrowed[id] : undefined
