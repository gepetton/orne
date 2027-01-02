import { expect, test } from '@playwright/test'
import { createServer as createHttp, request, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createServer, type ViteDevServer } from 'vite'
import { fromOwnPage, localApiProxy, localApiTarget } from '../tools/local-api'

// Node only: a stand-in API on loopback behind the dev server's own proxy. No page and no outside host.
const key = 'synthetic-developer-key-0123456789abcdef'
const seen: { url: string; headers: IncomingHttpHeaders }[] = []
let api: Server
let dev: ViteDevServer
let port: number

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  api = createHttp((req, res) => { seen.push({ url: req.url ?? '', headers: req.headers }); res.end('{}') })
  api.on('upgrade', (req, socket) => { seen.push({ url: req.url ?? '', headers: req.headers }); socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n') })
  await new Promise<void>(done => api.listen(0, '127.0.0.1', done))
  dev = await createServer({
    configFile: false, envDir: false, logLevel: 'silent', appType: 'custom', optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, proxy: localApiProxy({ target: `http://127.0.0.1:${(api.address() as AddressInfo).port}`, key }) },
  })
  await dev.listen()
  port = (dev.httpServer?.address() as AddressInfo).port
})
test.afterAll(async () => { await dev?.close(); api?.close() })
test.beforeEach(() => { seen.length = 0 })

function send(headers: Record<string, string>, path = '/api/v1/competitions') {
  return new Promise<{ status: number; headers: IncomingHttpHeaders }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { Host: `localhost:${port}`, ...headers } }, res => {
      res.resume()
      resolve({ status: res.statusCode ?? 0, headers: res.headers })
    })
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve({ status: res.statusCode ?? 0, headers: res.headers }) })
    req.on('error', reject)
    req.end()
  })
}

test('the page of this server gets the key added on the way, and nothing of the browser but its login goes along', async () => {
  const answer = await send({ 'Sec-Fetch-Site': 'same-origin', Authorization: 'Bearer member', Cookie: 'a=b', Referer: `http://localhost:${port}/arena`, 'X-Orne-Dev-Key': 'from the page' })
  expect(answer.status).toBe(200)
  expect(JSON.stringify(answer.headers)).not.toContain(key)
  expect(seen).toHaveLength(1)
  expect(seen[0]?.headers).toMatchObject({ 'x-orne-dev-key': key, authorization: 'Bearer member' })
  for (const header of ['cookie', 'referer', 'origin']) expect(seen[0]?.headers[header], header).toBeUndefined()
  expect((await send({ Origin: `http://localhost:${port}` })).status).toBe(200)
})

test('the websocket handshake gets the key under the same rule', async () => {
  const upgrade = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'MDEyMzQ1Njc4OWFiY2RlZg==' }
  expect((await send({ ...upgrade, Origin: `http://localhost:${port}` }, '/api/v1/ws')).status).toBe(101)
  expect(seen[0]?.headers['x-orne-dev-key']).toBe(key)
  expect(seen[0]?.headers.origin).toBeUndefined()
  seen.length = 0
  expect((await send({ ...upgrade, Origin: 'https://elsewhere.example' }, '/api/v1/ws')).status).toBe(404)
  expect(seen).toHaveLength(0)
})

test('another site, another local port, a rebound name and a caller without a page reach nothing', async () => {
  const same = { 'Sec-Fetch-Site': 'same-origin' }
  for (const headers of [
    { Origin: 'https://elsewhere.example' }, { Origin: 'http://localhost:1' }, { Origin: 'null' }, { Origin: `http://127.0.0.1:${port}` },
    { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': 'none' },
    { Origin: `http://localhost:${port}`, 'Sec-Fetch-Site': 'cross-site' }, {},
  ]) expect((await send(headers)).status, JSON.stringify(headers)).toBeGreaterThanOrEqual(400)
  expect((await send({ ...same, Host: `elsewhere.example:${port}`, Origin: `http://elsewhere.example:${port}` })).status).toBeGreaterThanOrEqual(400)
  expect(seen).toHaveLength(0)
  const from = (remoteAddress: string, host = 'localhost:5174') => fromOwnPage({ headers: { host, ...{ 'sec-fetch-site': 'same-origin' } }, socket: { remoteAddress } } as never)
  expect(from('127.0.0.1')).toBe(true)
  expect(from('100.64.0.7')).toBe(false)
  expect(from('127.0.0.1', 'localhost.elsewhere.example')).toBe(false)
  expect(from('127.0.0.1', 'elsewhere.example@localhost')).toBe(false)
})

test('without a usable key or an https API everything stays as it was', () => {
  const api = 'https://api.orne.test'
  expect(localApiTarget({ VITE_API_BASE_URL: api, ORNE_SITE_DEV_KEY: key })).toEqual({ target: api, key })
  for (const env of [
    { VITE_API_BASE_URL: api }, { VITE_API_BASE_URL: api, ORNE_SITE_DEV_KEY: '' }, { VITE_API_BASE_URL: api, ORNE_SITE_DEV_KEY: 'short' },
    { VITE_API_BASE_URL: api, ORNE_SITE_DEV_KEY: `${key}\n${key}` }, { ORNE_SITE_DEV_KEY: key }, { VITE_API_BASE_URL: 'http://api.orne.test', ORNE_SITE_DEV_KEY: key },
    { VITE_API_BASE_URL: `${api}/path`, ORNE_SITE_DEV_KEY: key },
  ]) expect(localApiTarget(env), JSON.stringify(Object.keys(env))).toBeNull()
})
