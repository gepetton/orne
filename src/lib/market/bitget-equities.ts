export const bitgetSource = 'Bitget USDT-M Futures'
export const bitgetSourceUrl = 'https://www.bitget.com/'
export const isBitgetInstrument = (instrumentId: string | undefined) => !!instrumentId?.startsWith('bitget:')
