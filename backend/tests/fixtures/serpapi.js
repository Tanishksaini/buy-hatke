// Test-only SerpApi transport. All prices and products below are fixtures.
const cases = [
  ['iphone', 'Apple iPhone 16 128GB', 'www.amazon.in/dp/B012345678'],
  ['galaxy', 'Samsung Galaxy S25 Ultra 256GB', 'www.flipkart.com/galaxy-s25-ultra/p/abc123'],
  ['1000xm5', 'Sony WH-1000XM5', 'www.amazon.in/dp/B012345679'],
  ['master', 'Logitech MX Master 3S', 'www.amazon.in/dp/B012345670']
]
export async function fixtureFetch(input) {
  const url = new URL(input)
  if (url.origin !== 'https://serpapi.com') throw new Error('Unexpected fixture host')
  const query = url.searchParams.get('q') || ''
  const engine = url.searchParams.get('engine')
  if (engine === 'google') {
    const hit = cases.find(([, , path]) => query.includes(path.split('/').at(-1)))
    return Response.json({ organic_results: hit ? [{ title: hit[1] + ' : Amazon.in: Electronics', link: 'https://' + hit[2] }] : [] })
  }
  if (engine === 'google_immersive_product') {
    return Response.json({ product_results: { title: cases[0][1], stores: [
      { name: 'Croma', title: cases[0][1], price: '₹60,000', extracted_price: 60000, link: 'https://www.croma.com/p/fixture', shipping: 'Free shipping', coupon: 'TEST-ONLY' },
      { name: 'Vijay Sales', title: 'Apple iPhone 16 256GB', price: '₹10,000', link: 'https://www.vijaysales.com/p/fixture' }
    ] } })
  }
  const hit = cases.find(([keyword]) => query.toLowerCase().includes(keyword))
  if (!hit) return Response.json({ shopping_results: [] })
  const [keyword, title, path] = hit
  return Response.json({ shopping_results: [
    { title, source: keyword === 'galaxy' ? 'Flipkart' : 'Amazon.in', price: '₹64,999', extracted_price: 64999, link: 'https://' + path, ...(keyword === 'iphone' ? { immersive_product_page_token: 'test-only-immersive-token' } : {}) },
    ...(keyword === 'iphone' ? [{ title: 'Apple iPhone 16 Pro 128GB', source: 'Apple', price: '₹20,000', link: 'https://www.apple.com/in/iphone-16-pro/' }] : [])
  ] })
}

