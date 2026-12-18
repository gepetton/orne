/**
 * Binary frames of the tab display socket (`/api/v1/ws?encoding=msgpack`, format 1). Each hub event
 * is a MessagePack array `[1, type, seq, data]`. Object keys listed in `fields` arrive as their
 * index; decimals and times stay exact strings, so a decoded value equals what `JSON.parse` gives
 * for the JSON frame. Quotes are `[sentAtMillis, [[keyRef, kind, body], ...]]` with a per-connection
 * key reference after a key's first use; domestic views are `[view, snapshot, data, unavailable]`.
 * Replies (ack, pong, error) stay JSON text frames.
 */
export const binaryFormat = 1

// Append only: the server's UnifiedStreamBinary.FIELDS, index = wire code.
const fields = ['v', 'id', 'limits', 'items', 'views', 'maintenance', 'version', 'encoding', 'key', 'value', 'currency',
  'status', 'reasons', 'asOf', 'change', 'changeBasis', 'change24h', 'sourceChange24h', 'display', 'absolute', 'percent',
  'baselineValue', 'baselineObservedAt', 'baselineSourceAt', 'baselineEvidenceId', 'currentAsOf', 'comparison',
  'sessionDate', 'closesAt', 'previousClosesAt', 'kind', 'market', 'timeZone', 'rollover', 'calendarThrough', 'reason',
  'captureMethod', 'recoveredAt', 'baselineKrw', 'basisFxSource', 'sourceInstrument', 'barTime', 'fxSource',
  'fxObservedAt', 'expiresAt', 'state', 'instrumentId', 'fxTimeKind', 'displayInvalidated', 'lastDisplay',
  'unavailable', 'snapshot', 'data', 'view', 'source', 'open', 'high', 'low', 'close', 'volume', 'time', 'bars',
  'chart', 'daily', 'minute']
const events = ['hello', 'status', 'quotes', 'domestic', 'heartbeat']
const maxKeyRefs = 1024
const extNumber = 1
const text = new TextDecoder('utf-8', { fatal: true })

/** Reads one MessagePack value of the subset the server writes. Throws on anything else. */
export function unpack(bytes: Uint8Array): unknown {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0
  const take = (n: number) => {
    if (n < 0 || at + n > bytes.length) throw new Error('TRUNCATED_FRAME')
    const start = at
    at += n
    return start
  }
  const byte = () => view.getUint8(take(1))
  const str = (n: number) => { const start = take(n); return text.decode(bytes.subarray(start, start + n)) }
  const arr = (n: number) => { const out: unknown[] = []; for (let i = 0; i < n; i++) out.push(read()); return out }
  const map = (n: number) => {
    const out: Record<string, unknown> = {}
    for (let i = 0; i < n; i++) {
      const key = read()
      const name = typeof key === 'number' ? fields[key] : key
      if (typeof name !== 'string') throw new Error('INVALID_FIELD')
      out[name] = read()
    }
    return out
  }
  function read(): unknown {
    const b = byte()
    if (b <= 0x7f) return b
    if (b >= 0xe0) return b - 256
    if ((b & 0xe0) === 0xa0) return str(b & 0x1f)
    if ((b & 0xf0) === 0x90) return arr(b & 0x0f)
    if ((b & 0xf0) === 0x80) return map(b & 0x0f)
    switch (b) {
      case 0xc0: return null
      case 0xc2: return false
      case 0xc3: return true
      case 0xd2: return view.getInt32(take(4))
      case 0xd3: {
        const value = view.getBigInt64(take(8))
        // Same as JSON.parse: integers beyond 2^53 lose precision as numbers. The stream sends none.
        return Number(value)
      }
      case 0xd9: return str(byte())
      case 0xda: return str(view.getUint16(take(2)))
      case 0xdb: return str(view.getUint32(take(4)))
      case 0xdc: return arr(view.getUint16(take(2)))
      case 0xdd: return arr(view.getUint32(take(4)))
      case 0xde: return map(view.getUint16(take(2)))
      case 0xdf: return map(view.getUint32(take(4)))
      case 0xc7: {
        const length = byte()
        if (byte() !== extNumber) throw new Error('INVALID_EXT')
        // A non-integral JSON number, as its JSON text: read exactly as JSON.parse would.
        return JSON.parse(str(length)) as number
      }
      default: throw new Error('INVALID_FRAME')
    }
  }
  const value = read()
  if (at !== bytes.length) throw new Error('TRAILING_BYTES')
  return value
}

export type BinaryEvent = { type: string; seq: number; data: unknown }

/** One per connection: key references continue across the connection's frames. */
export function createBinaryDecoder() {
  const keys: string[] = []
  return (bytes: Uint8Array): BinaryEvent => {
    const frame = unpack(bytes)
    if (!Array.isArray(frame) || frame.length !== 4 || frame[0] !== binaryFormat) throw new Error('INVALID_TAB_EVENT')
    const [, code, seq, data] = frame as [number, unknown, unknown, unknown]
    const type = typeof code === 'number' ? events[code] : undefined
    if (!type || typeof seq !== 'number') throw new Error('INVALID_TAB_EVENT')
    if (type === 'quotes') return { type, seq, data: quotes(data, keys) }
    if (type === 'domestic') return { type, seq, data: domestic(data) }
    return { type, seq, data }
  }
}

function quotes(data: unknown, keys: string[]) {
  if (!Array.isArray(data) || data.length !== 2 || typeof data[0] !== 'number' || !Array.isArray(data[1])) throw new Error('INVALID_TAB_QUOTES')
  const items = (data[1] as unknown[]).map(entry => {
    if (!Array.isArray(entry) || entry.length !== 3) throw new Error('INVALID_TAB_QUOTES')
    const [ref, kind, body] = entry as [unknown, unknown, unknown]
    let key: string | undefined
    if (typeof ref === 'string') {
      key = ref
      if (keys.length < maxKeyRefs) keys.push(ref)
    } else if (typeof ref === 'number') key = keys[ref]
    if (key === undefined) throw new Error('UNKNOWN_KEY_REF')
    if (kind === 0) return { key, row: body }
    if (kind === 1) return { key, patch: body }
    throw new Error('INVALID_TAB_QUOTES')
  })
  // The JSON frame's packet shape; sentAt is epoch milliseconds instead of ISO text.
  return { v: binaryFormat, items, sentAt: data[0] as number }
}

function domestic(data: unknown) {
  if (!Array.isArray(data) || data.length !== 4 || typeof data[0] !== 'string') throw new Error('INVALID_TAB_EVENT')
  const [view, snapshot, body, unavailable] = data as [string, unknown, unknown, unknown]
  if (typeof unavailable === 'string') return { v: binaryFormat, view, unavailable }
  return { v: binaryFormat, view, snapshot, data: body }
}
