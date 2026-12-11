import { beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'

let api
beforeAll(async () => {
  process.env.DEMO_MODE = 'true'
  const { default: app } = await import('../src/index.js')
  api = request(app)
})

describe('demo API', () => {
  it('labels demo mode and excludes unknown shipping from rankings', async () => {
    expect((await api.get('/api/health').expect(200)).body.demo).toBe(true)
    const { body } = await api.get('/api/products/iphone-16').expect(200)
    expect(body.stores).toBe(2)
    expect(body.lowest).toBe(6299000)
    expect(body.listings[2].ranked).toBe(false)
  })
  it('streams real search results', async () => {
    const { body } = await api.post('/api/search').send({ query: 'iPhone 16' }).expect(202)
    const stream = await api.get('/api/search/' + body.id + '/events').expect(200)
    expect(stream.text).toContain('iphone-16')
    expect(stream.text).toContain('"complete":true')
  })
  it('resolves a catalog URL without retrieving a page', async () => {
    const { body } = await api.post('/api/products/resolve-url').send({ url: 'https://www.apple.com/in/iphone-16/' }).expect(200)
    expect(body.id).toBe('iphone-16')
  })
  it('enforces access to personal and admin endpoints', async () => {
    await api.get('/api/admin/analytics').expect(401)
    await api.get('/api/wishlist').expect(401)
  })
  it('returns no synthetic history and grounds the assistant price', async () => {
    expect((await api.get('/api/products/iphone-16/price-history')).body).toEqual([])
    const { body } = await api.post('/api/ai/shopping-assistant').send({ question: 'Wait?', ids: ['iphone-16'] }).expect(200)
    expect(body.best[0].payable).toBe(6299000)
    expect(body.limitations.join(' ')).toMatch(/insufficient history/)
  })
})
