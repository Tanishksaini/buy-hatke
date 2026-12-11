import { expect, it } from 'vitest'
import { extractMetadata } from '../src/providers/product-metadata.js'
import { parseRetailerUrl } from '../src/providers/url.js'
import { observedMatch } from '../src/providers/shopping.js'

const reference = parseRetailerUrl('https://www.amazon.com/item/dp/B0FLNCHYWW?tag=private')
it('reads vendor identity separately from advertised compatibility', () => {
  const product = extractMetadata(`<link rel="canonical" href="https://www.amazon.com/dp/B0FLNCHYWW">
  <script type="application/ld+json">{"@type":"Product","name":"65W USB-C Charger for Lenovo","brand":{"name":"Example Power"},"manufacturer":{"name":"Example Electronics"},"mpn":"EX-65C","additionalProperty":[{"name":"Compatibility","value":"ThinkPad models listed by the manufacturer"}],"image":"https://images.example.com/item.jpg"}</script>`, reference)
  expect(product.identity).toEqual({ brand: 'Example Power', model: 'EX-65C', manufacturer: 'Example Electronics' })
  expect(product.specs).toMatchObject({ Wattage: '65W', Connector: 'USB-C', Compatibility: expect.any(String) })
  expect(product.reference).toMatchObject({ country: 'US', currency: 'USD', url: 'https://www.amazon.com/dp/B0FLNCHYWW' })
})
it('falls back to product Open Graph and refuses access gates and unrelated canonicals', () => {
  const metadata = '<meta property="og:type" content="product"><meta property="og:title" content="Example Charger 65W USB-C">'
  expect(extractMetadata(metadata, reference)?.extractionMethod).toBe('Open Graph')
  expect(extractMetadata('<form action="/errors/validateCaptcha"></form>' + metadata, reference)).toBeNull()
  expect(extractMetadata('<link rel="canonical" href="/dp/B000000001">' + metadata, reference)).toBeNull()
})
it.each(['Lenovo 45W USB-C charger', 'Lenovo 65W slim tip charger', '65W USB-C charger for Lenovo'])('excludes charger variants from exact ranking: %s', candidate => {
  expect(observedMatch('Lenovo 65W USB-C charger', candidate, true).status).not.toBe('exact match')
})

