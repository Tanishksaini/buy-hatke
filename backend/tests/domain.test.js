import { describe, expect, it } from 'vitest'
import { matchProduct } from '../src/matching/identity.js'
import { calculatePrice, compareListings } from '../src/pricing/price.js'
import { parseRetailerUrl } from '../src/providers/url.js'

const identity = { brand: 'Apple', model: 'A3287', condition: 'new', storage: '128 GB', colour: 'Black', quantity: 1 }
describe('product matching', () => {
  it.each([['storage', '256 GB'], ['condition', 'refurbished'], ['quantity', 2], ['colour', 'Green'], ['model', 'A3290'], ['size', '9']])('checks %s', (key, value) => {
    const anchor = key === 'size' ? { ...identity, size: '8' } : identity
    expect(matchProduct(anchor, { ...anchor, [key]: value }).status).toBe('variant mismatch')
  })
  it('requires variant evidence for ranking', () => {
    expect(matchProduct(identity, { ...identity, storage: undefined }).status).toBe('probable match')
    expect(matchProduct(identity, identity).status).toBe('exact match')
  })
})
describe('pricing', () => {
  it('keeps unknown shipping out of comparisons', () => {
    expect(calculatePrice({ price: 1000, shipping: null }).payable).toBeNull()
  })
  it('excludes ineligible, expired and exchange offers and avoids stacking', () => {
    const verified = { verified: true, kind: 'instant', amount: 250 }
    const listing = { price: 2000, shipping: 100, offers: [
      { ...verified }, { ...verified, amount: 300, bank: 'A' },
      { ...verified, amount: 700, kind: 'exchange' }, { ...verified, amount: 900, expiresAt: '2000-01-01' }
    ] }
    expect(calculatePrice(listing).payable).toBe(1850)
    expect(calculatePrice(listing, { bank: 'A' }).payable).toBe(1800)
  })
  it('withholds stale and ambiguous evidence from ranking', () => {
    const listing = { id: 'one', identity, price: 1500, shipping: 0, stock: 'in_stock', verified: false }
    expect(compareListings({ identity }, [listing], matchProduct)[0].ranked).toBe(false)
  })
})
describe('retailer URL validation', () => {
  it('extracts supported retailer identifiers', () => {
    expect(parseRetailerUrl('https://www.amazon.in/dp/B012345678?tag=anything').id).toBe('B012345678')
  })
  it.each(['file:///test', 'https://localhost/a', 'https://127.0.0.1/', 'https://169.254.169.254/', 'https://amazon.in.attacker.example/', 'https://name@amazon.in/dp/B012345678', 'https://amazon.in:8080/'])('rejects %s', url => {
    expect(() => parseRetailerUrl(url)).toThrow()
  })
})
