import { expect, it, vi } from 'vitest'
import { isRetailerShortLink, resolveRetailerShortLink } from '../src/providers/short-url.js'
import { parseRetailerUrl } from '../src/providers/url.js'

const dns = async () => [{ address: '8.8.8.8' }]
it.each([
  ['https://amzn.in/d/05ZH7vNc', 'https://www.amazon.in/dp/B0HJB696TW?ref=share', 'B0HJB696TW'],
  ['https://amzn.to/abc123', 'https://www.amazon.in/gp/aw/d/B012345678?tag=tracking', 'B012345678'],
  ['https://a.co/d/abc123', 'https://www.amazon.com/item/dp/B012345678', 'B012345678'],
  ['https://dl.flipkart.com/s/abc123', 'https://www.flipkart.com/item/p/abc123?utm_source=share', 'abc123'],
  ['https://fkrt.it/abc123', 'https://flipkart.com/item/p/abc123?pid=PRODUCT123&affid=foo', 'PRODUCT123']
])('recognizes and resolves %s', async (input, destination, id) => {
  expect(isRetailerShortLink(input)).toBe(true)
  const redirect = vi.fn(async () => ({ status: 301, location: destination }))
  const result = await resolveRetailerShortLink(input, { dns, redirect })
  expect(result.id).toBe(id)
  expect(result.url).not.toMatch(/ref=|tag=|utm_|affid=/)
  expect(redirect).toHaveBeenCalledTimes(1)
})

it('follows a bounded same-retailer chain and never contacts the final merchant page', async () => {
  const redirect = vi.fn()
    .mockResolvedValueOnce({ status: 302, location: 'https://amzn.in/d/next' })
    .mockResolvedValueOnce({ status: 301, location: 'https://amazon.in/dp/B012345678' })
  await expect(resolveRetailerShortLink('https://amzn.to/start', { dns, redirect })).resolves.toMatchObject({ id: 'B012345678' })
  expect(redirect.mock.calls.map(call => call[0].hostname)).toEqual(['amzn.to', 'amzn.in'])
})

it.each(['https://amzn.in.attacker.example/d/abc', 'https://amzn.in@attacker.example/d/abc', 'https://amzn.in:8443/d/abc'])('rejects unsupported retailer hosts and ports: %s', input => {
  expect(isRetailerShortLink(input)).toBe(false)
  expect(() => parseRetailerUrl(input)).toThrow()
})

it.each(['http://amazon.in/dp/B012345678', 'https://169.254.169.254/dp/B012345678', 'https://flipkart.com/p/abc', 'https://amazon.in/'])('fails closed on invalid redirect %s', async location => {
  const redirect = vi.fn(async () => ({ status: 302, location }))
  await expect(resolveRetailerShortLink('https://amzn.to/start', { dns, redirect })).rejects.toThrow()
  expect(redirect).toHaveBeenCalledTimes(1)
})

it('rejects private DNS and expired links', async () => {
  const redirect = vi.fn(async () => ({ status: 404 }))
  await expect(resolveRetailerShortLink('https://amzn.to/start', { dns: async () => [{ address: '127.0.0.1' }], redirect })).rejects.toThrow(/public IPv4/)
  expect(redirect).not.toHaveBeenCalled()
  await expect(resolveRetailerShortLink('https://amzn.to/expired', { dns, redirect })).rejects.toThrow(/404/)
})

