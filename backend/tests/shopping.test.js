import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import request from 'supertest'
import { fixtureFetch } from './fixtures/serpapi.js'

let api
let observedMatch
const transport = vi.fn(fixtureFetch)
beforeAll(async () => {
  vi.stubEnv('DEMO_MODE', 'false')
  vi.stubEnv('SERPAPI_API_KEY', 'test-only')
  vi.stubEnv('DATABASE_URL', '')
  vi.stubEnv('REDIS_URL', '')
  vi.stubGlobal('fetch', transport)
  const { app } = await import('../src/index.js')
  api = request(app)
  ;({ observedMatch } = await import('../src/providers/shopping.js'))
})
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

async function search(query) {
  const { body } = await api.post('/api/search').send({ query }).expect(202)
  const stream = await api.get('/api/search/' + body.id + '/events').expect(200)
  const states = stream.text.split('\n').filter(line => line.startsWith('data: ')).map(line => JSON.parse(line.slice(6)))
  expect(states.at(-1).complete).toBe(true)
  return states.at(-1)
}

it.each(['iPhone 16 128GB', 'Samsung Galaxy S25 Ultra 256GB', 'Sony WH-1000XM5', 'Logitech MX Master 3S'])('renders comparison evidence for %s', async query => {
  const state = await search(query)
  const { body } = await api.get('/api/search/' + state.id + '/comparison/' + state.results[0].id).expect(200)
  expect(body.listings.length).toBeGreaterThan(0)
  expect(body.listings.every(row => row.verification === 'shopping_observed' && !row.verified)).toBe(true)
  expect(body.comparison.lowestPrice).toBe(query.includes('iPhone') ? 6000000 : 6499900)
  expect(body.comparison.totalStores).toBe(query.includes('iPhone') ? 2 : 1)
  expect(body.listings.every(row => !row.title.includes('Pro'))).toBe(true)
})
it.each(['https://www.amazon.in/some-product/dp/B012345678', 'https://www.amazon.in/gp/product/B012345678', 'https://www.flipkart.com/galaxy-s25-ultra/p/abc123'])('identifies a URL before shopping: %s', async url => {
  transport.mockClear()
  const state = await search(url)
  expect(state.results[0].observationCount).toBeGreaterThan(0)
  expect(transport.mock.calls.map(([input]) => new URL(input).searchParams).filter(params => params.get('engine') === 'google_shopping').every(params => !params.get('q').includes('https://'))).toBe(true)
})
it('keeps different variants and ambiguous evidence outside the ranking', () => {
  expect(observedMatch('iPhone 16 128 GB', 'Apple iPhone 16 128GB').status).toBe('exact match')
  expect(observedMatch('iPhone 16 128GB', 'Apple iPhone 16 Pro 128GB', true).status).toBe('variant mismatch')
  expect(observedMatch('iPhone 16 128GB', 'Apple iPhone 16 256GB', true).status).toBe('variant mismatch')
  expect(observedMatch('iPhone 16 128GB', 'Apple iPhone 16').status).toBe('unverified match')
})
it('reports missing result and rejects unsupported URLs', async () => {
  const state = await search('Unknown product fixture')
  expect(state.results).toEqual([])
  expect(state.warnings.join(' ')).toMatch(/no product results/i)
  await api.post('/api/search').send({ query: 'https://127.0.0.1/' }).expect(400)
})
it('returns sanitized diagnostics and a friendly quota failure', async () => {
  transport.mockResolvedValueOnce(new Response(null, { status: 429 }))
  const state = await search('quota test')
  expect(state.warnings.join(' ')).toMatch(/quota or rate limit/i)
  const { body } = await api.get('/api/dev/providers').expect(200)
  expect(body.shopping.keyConfigured).toBe(true)
  expect(JSON.stringify(body)).not.toContain('test-only')
})

it.each([
  [() => new Response(null, { status: 401 }), 'PROVIDER_INVALID_KEY'],
  [() => { throw new DOMException('Test timeout', 'TimeoutError') }, 'PROVIDER_TIMEOUT']
])('preserves provider failure codes', async (fail, code) => {
  transport.mockImplementationOnce(async () => fail())
  const state = await search('failure fixture ' + code)
  expect(state.errorCodes).toContain(code)
  expect(state.results).toEqual([])
})
