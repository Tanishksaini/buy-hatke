const domains = {
  'amazon.in': 'Amazon India', 'amazon.com': 'Amazon', 'flipkart.com': 'Flipkart', 'croma.com': 'Croma',
  'reliancedigital.in': 'Reliance Digital', 'vijaysales.com': 'Vijay Sales',
  'tatacliq.com': 'Tata CLiQ', 'myntra.com': 'Myntra', 'ajio.com': 'AJIO',
  'nykaa.com': 'Nykaa', 'samsung.com': 'Samsung', 'apple.com': 'Apple'
}

export function parseRetailerUrl(input) {
  let url
  try { url = new URL(input) } catch { throw new Error('Invalid product URL') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) throw new Error('Invalid product URL')
  const domain = url.hostname.replace(/^www\./, '')
  if (!Object.hasOwn(domains, domain)) throw Object.assign(new Error('This retailer URL is unsupported'), { code: 'UNSUPPORTED_RETAILER' })
  const amazon = domain === 'amazon.in' || domain === 'amazon.com'
  const id = amazon ? url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1]?.toUpperCase()
    : domain === 'flipkart.com' ? url.searchParams.get('pid') || url.pathname.match(/\/p\/([a-z0-9]+)\/?$/i)?.[1] : null
  url.hash = ''
  if (amazon && id) {
    url.pathname = '/dp/' + id
    url.search = ''
  } else {
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|srsltid$|ref_?$|tag$|social_share$|affid$|affExtParam)/i.test(key)) url.searchParams.delete(key)
  }
  return { url: url.href, domain, retailer: domains[domain], id, country: domain === 'amazon.com' ? 'US' : domain === 'apple.com' || domain === 'samsung.com' ? (url.pathname.startsWith('/in/') ? 'IN' : null) : 'IN', currency: domain === 'amazon.com' ? 'USD' : null }
}
