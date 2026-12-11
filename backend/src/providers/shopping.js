import { createHash } from 'node:crypto'
import pino from 'pino'
import { error } from '../config.js'
import { parseRetailerUrl } from './url.js'
import { BaseProvider } from './catalog.js'

const log = pino()
const country = (process.env.SHOPPING_COUNTRY || 'IN').toLowerCase()
const currency = process.env.SHOPPING_CURRENCY || 'INR'
const keyFor = value => createHash('sha256').update(value).digest('hex').slice(0, 24)
const safeUrl = value => {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && url.hostname.includes('.') && !/^\d|\.(local|internal)$/i.test(url.hostname)) return url
  } catch { /* Missing or malformed provider URL. */ }
  return null
}
const merchantUrl = value => {
  const url = safeUrl(value)
  if (!url || /(^|\.)(google\.[\w.]+|serpapi\.com|amzn\.to)$/i.test(url.hostname) || url.pathname === '/') return null
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|srsltid$|gclid$|tag$)/i.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  url.hash = ''
  return url
}
const clean = title => title.normalize('NFKC').toLowerCase().replace(/(\d)\s+(gb|tb|mm|pack)\b/g, '$1$2')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const qualifiers = /\b(?:pro|max|plus|ultra|mini|lite|fe|se|air|smart|classic|fold|flip)\b/g
const variantPatterns = [
  /\b\d+(?:gb|tb)\b/g, /\b(?:refurbished|renewed|used|open box|pre owned)\b/g,
  /\b(?:black|white|blue|green|pink|silver|gold|purple|yellow|red|grey|gray|teal|midnight|starlight|ultramarine|titanium|graphite)\b/g,
  /\b(?:size \d+|\d+(?:mm|pack)|pack of \d+)\b/g
]
const accessory = /\b(?:case|cover|charger|protector|skin|strap|cable|adapter|replacement|stand|earpads|for|compatible|combo|bundle)\b/
const brandAliases = { iphone: 'apple', galaxy: 'samsung', 'wh 1000xm5': 'sony', 'mx master': 'logitech' }
function identity(title) {
  const normalized = clean(title)
  const alias = Object.keys(brandAliases).find(value => normalized.includes(value))
  const brand = Object.values(brandAliases).find(value => normalized.startsWith(value + ' ')) || brandAliases[alias]
  const text = normalized.replace(/\b(?:cell phone|mobile phone|smartphone|wireless headphones|wireless mouse|unlocked|brand new|mobile|phone|headphones|mouse)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const model = alias && {
    iphone: /\biphone \d+(?:e)?(?: (?:pro max|pro|plus|mini))?/,
    galaxy: /\bgalaxy [a-z]\d+(?: (?:ultra|plus|fe))?/,
    'wh 1000xm5': /\bwh 1000xm5\b/,
    'mx master': /\bmx master \d+s?\b/
  }[alias].exec(text)?.[0]
  return { title: normalized, brand, model, text: brand ? text.replace(new RegExp('^' + brand + ' '), '') : text }
}
export function observedMatch(anchor, candidate, sameProduct = false) {
  const a = identity(anchor)
  const b = identity(candidate)
  const conflicts = []
  const charging = /\b(?:charger|power adapter|ac adapter)\b/
  const charger = charging.test(a.title) || charging.test(b.title)
  if (charger) {
    const watts = /\b(\d{1,4}) ?w(?:att[s]?)?\b/
    const connector = /\b(?:usb[ -]?c|type[ -]?c|slim[ -]?tip|barrel)\b/
    const plug = title => title.match(connector)?.[0].replace(/type|usb/g, 'usb').replace(/[ -]/g, '')
    const aPower = a.title.match(watts)?.[1]
    const bPower = b.title.match(watts)?.[1]
    const aPlug = plug(a.title)
    const bPlug = plug(b.title)
    if (aPower && bPower && aPower !== bPower) conflicts.push('wattage')
    if (aPlug && bPlug && aPlug !== bPlug) conflicts.push('connector')
    const compatible = /\b(?:for|compatible|replacement)\b/
    if (compatible.test(a.title) !== compatible.test(b.title)) {
      if (!conflicts.length && aPower && aPower === bPower && aPlug && aPlug === bPlug && /\blenovo\b/.test(a.title) && /\blenovo\b/.test(b.title)) {
        return { status: 'compatible alternative', confidence: .5, reasons: ['Advertised Lenovo compatibility. Confirm the exact laptop model before purchase.'] }
      }
      conflicts.push('original vs compatible accessory')
    }
    if (conflicts.length) return { status: 'variant mismatch', confidence: 0, reasons: conflicts }
    if (!aPower || !bPower || !aPlug || !bPlug || a.text !== b.text) {
      return { status: 'unverified match', confidence: .5, reasons: ['Confirm charger brand, model, connector and compatibility'] }
    }
  }
  if (a.brand && b.brand && a.brand !== b.brand) conflicts.push('brand')
  if (a.model && b.model && a.model !== b.model) conflicts.push('model')
  const genericModel = /\b(?:m[1-9]|(?:rtx|rx) \d{4}|[a-z]{2,}[0-9]{3,}[a-z0-9]*)\b/g
  const aModels = a.title.match(genericModel) ?? []
  const bModels = b.title.match(genericModel) ?? []
  if (aModels.length && bModels.length && !aModels.some(model => bModels.includes(model))) conflicts.push('model number')
  if (accessory.test(a.title) !== accessory.test(b.title)) conflicts.push('accessory or bundle')
  const fields = ['storage/RAM', 'condition', 'colour', 'size/quantity']
  const missing = []
  for (const [index, pattern] of variantPatterns.entries()) {
    const first = [...new Set(a.title.match(pattern) ?? [])].sort().join(',')
    const second = [...new Set(b.title.match(pattern) ?? [])].sort().join(',')
    if (first && second && first !== second) conflicts.push(fields[index])
    else if (first !== second) missing.push(fields[index])
  }
  if ((a.title.match(qualifiers) ?? []).join() !== (b.title.match(qualifiers) ?? []).join() && !a.model && !b.model && !sameProduct) missing.push('model qualifier')
  if (conflicts.length) return { status: 'variant mismatch', confidence: 0, reasons: conflicts }
  const sameModel = a.model && a.model === b.model && a.brand === b.brand
  if ((!missing.length && (a.text === b.text || sameModel)) || (sameProduct && !missing.includes('condition'))) {
    return { status: 'exact match', confidence: sameProduct ? .96 : .9, reasons: [sameProduct ? 'Same Google product with no conflicting variant evidence' : sameModel ? 'Model and observed variant attributes agree' : 'Normalized titles agree'] }
  }
  return { status: 'unverified match', confidence: .5, reasons: missing.length ? missing : ['Product identity differs or is incomplete'] }
}

function paise(text, extracted) {
  if (typeof text !== 'string') return null
  if (currency !== 'INR') return null
  const match = text.trim().match(/^(?:₹|INR\s*|Rs\.?\s*)([\d,]+)(?:\.(\d{1,2}))?$/i)
  if (!match) return null
  const amount = Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] || '').padEnd(2, '0'))
  return Number.isSafeInteger(amount) && (extracted == null || Math.round(extracted * 100) === amount) ? amount : null
}
function normalize(row, title, checkedAt, options = {}) {
  const retailer = row.name || row.source
  const url = merchantUrl(row.link) || merchantUrl(row.product_link)
  if (!retailer || !url) return null
  const seller = typeof row.seller === 'string' ? row.seller : null
  const price = paise(row.price, row.extracted_price)
  const shipping = /^(?:free|free shipping|free delivery)$/i.test(row.shipping?.trim?.() ?? '') ? 0 : paise(row.shipping, row.shipping_extracted)
  const explicitTotal = paise(row.total, row.extracted_total)
  const total = explicitTotal !== null && price !== null && explicitTotal >= price ? explicitTotal
    : price !== null && shipping !== null && !row.additional_costs && !row.estimated_tax ? price + shipping : null
  const productTitle = row.title || title
  const condition = row.second_hand_condition || (/\b(refurbished|used|renewed|open box)\b/i.exec(productTitle)?.[0] ?? null)
  const matchTitle = condition && !productTitle.toLowerCase().includes(condition.toLowerCase()) ? productTitle + ' ' + condition : productTitle
  return {
    id: keyFor([url.hostname, seller, url.href].join('|')), retailer, seller, title: productTitle, url: url.href,
    image: safeUrl(row.thumbnail)?.href ?? options.image ?? null, logo: safeUrl(row.logo || row.source_icon)?.href ?? null,
    price, mrp: paise(row.original_price || row.old_price, row.extracted_original_price ?? row.extracted_old_price),
    shipping, currency, total, delivery: row.delivery || null, stock: Array.isArray(row.details_and_offers) ? row.details_and_offers.find(value => typeof value === 'string' && /^(?:in stock|out of stock)\b/i.test(value)) ?? null : null, condition,
    checkedAt, verification: 'shopping_observed', verified: false,
    identity: observedMatch(title, matchTitle, options.sameProduct),
    offers: [
      ...(row.coupon ? [{ label: 'Coupon reported by Google Shopping', code: row.coupon }] : []),
      ...((Array.isArray(row.details_and_offers) ? row.details_and_offers : []).filter(value => typeof value === 'string').slice(0, 8).map(label => ({ label })))
    ],
    rating: Number.isFinite(row.rating) ? row.rating : null, reviews: Number.isFinite(row.reviews) ? row.reviews : null
  }
}

const titleFrom = row => row.title.replace(/\s*(?::\s*Amazon\.in(?:\s*:.*)?|\s+[|–-]\s*(?:Amazon\.in|Flipkart|Apple(?:\s*\(IN\))?|Croma|Reliance Digital|Vijay Sales|Samsung India)(?:[\s:|].*)?)\s*$/i, '').trim()

export class ShoppingDiscoveryProvider extends BaseProvider {
  constructor(key, request = globalThis.fetch) {
    super()
    this.key = key
    this.request = request
    this.diagnostics = { connected: null, responseMs: null, raw: 0, matched: 0, rejected: 0, failure: null }
  }

  async call(engine, params) {
    const start = Date.now()
    try {
      const query = new URLSearchParams({ engine, google_domain: 'google.co.in', gl: country, hl: 'en', api_key: this.key, ...params })
      const response = await this.request('https://serpapi.com/search.json?' + query, { signal: AbortSignal.timeout(6500), redirect: 'error' })
      if (!response.ok) {
        const messages = { 401: 'SerpApi rejected the API key.', 403: 'SerpApi denied access. Check the key and plan.', 429: 'SerpApi quota or rate limit reached.' }
        throw error(502, messages[response.status] || 'SerpApi request failed (HTTP ' + response.status + ').', response.status === 429 ? 'PROVIDER_QUOTA_EXCEEDED' : [401, 403].includes(response.status) ? 'PROVIDER_INVALID_KEY' : undefined)
      }
      log.info({ engine, status: response.status }, '[SERPAPI] Response received')
      const body = await response.json()
      if (body.error && !/hasn.t returned any results|no results/i.test(body.error)) {
        const reason = /api key|unauthoriz/i.test(body.error) ? 'SerpApi rejected the API key.' : /quota|run out|rate.limit|credit/i.test(body.error) ? 'SerpApi quota or rate limit reached.' : 'SerpApi could not complete the request.'
        throw error(502, reason, /quota or rate limit/.test(reason) ? 'PROVIDER_QUOTA_EXCEEDED' : undefined)
      }
      Object.assign(this.diagnostics, { connected: true, responseMs: Date.now() - start, failure: null })
      return body
    } catch (cause) {
      const fault = cause.status ? cause : error(502, cause.name === 'TimeoutError' || cause.name === 'AbortError' ? 'SerpApi timed out.' : 'SerpApi is unreachable.', ['TimeoutError', 'AbortError'].includes(cause.name) ? 'PROVIDER_TIMEOUT' : undefined)
      Object.assign(this.diagnostics, { connected: false, responseMs: Date.now() - start, failure: fault.message })
      log.warn({ engine, reason: fault.message }, 'SerpApi request failed')
      throw fault
    }
  }

  async identify(reference) {
    const lookup = reference.id ? 'site:' + reference.domain + ' "' + reference.id + '"' : reference.url
    const result = await this.call('google', { q: lookup, num: '8' })
    const hit = (result.organic_results ?? []).find(row => {
      if (typeof row.title !== 'string') return false
      try {
        const link = parseRetailerUrl(row.link)
        return link.domain === reference.domain && ((reference.id && link.id === reference.id) || new URL(link.url).pathname.replace(/\/$/, '') === new URL(reference.url).pathname.replace(/\/$/, ''))
      } catch { return false }
    })
    return hit ? titleFrom(hit).slice(0, 250) : null
  }

  async searchProducts(query) {
    return (await this.discover(query)).products
  }

  async discover(query, exactTitle) {
    const normalizedQuery = query.normalize('NFKC').replace(/\s+/g, ' ').trim()
    log.info({ engine: 'google_shopping', query: normalizedQuery }, '[SERPAPI] Shopping query started')
    const result = await this.call('google_shopping', { q: normalizedQuery })
    const rows = (result.shopping_results ?? []).filter(row => typeof row.title === 'string' && row.title).slice(0, 24)
    const warnings = []
    const errorCodes = new Set()
    log.info({ count: rows.length }, '[SERPAPI] Shopping results received')
    const seen = new Set()
    const titles = rows.filter(row => {
      const id = identity(row.title).text
      if (seen.has(id)) return false
      seen.add(id)
      return !accessory.test(clean(row.title))
    })
    const primary = titles.find(row => observedMatch(normalizedQuery, row.title).status === 'exact match')
      || titles.find(row => {
        const anchor = identity(normalizedQuery)
        return anchor.model && anchor.model === identity(row.title).model && observedMatch(normalizedQuery, row.title).status !== 'variant mismatch'
      }) || titles[0]
    const anchor = exactTitle ? { ...(primary && observedMatch(exactTitle, primary.title).status === 'exact match' ? primary : {}), title: exactTitle } : primary
    const anchors = anchor ? [anchor, ...titles.filter(row => row !== primary && observedMatch(anchor.title, row.title).status !== 'exact match').slice(0, 5)] : []
    const checkedAt = new Date().toISOString()
    const products = await Promise.all(anchors.map(async (item, index) => {
      const image = safeUrl(item.thumbnail)?.href ?? null
      const listings = rows.map(row => normalize(row, item.title, checkedAt, { image })).filter(Boolean)
      const specs = Object.fromEntries(variantPatterns.flatMap((pattern, index) => {
        const values = clean(item.title).match(pattern)
        return values?.length ? [[['Capacity', 'Condition', 'Colour', 'Size or pack'][index], [...new Set(values)].join(', ')]] : []
      }))
      if (index < 2 && item.immersive_product_page_token) {
        try {
          const details = await this.call('google_immersive_product', { page_token: item.immersive_product_page_token })
          const product = details.product_results ?? {}
          const permitted = !product.title || observedMatch(item.title, product.title, true).status === 'exact match'
          for (const row of permitted && Array.isArray(product.stores) ? product.stores : []) {
            const listing = normalize(row, item.title, checkedAt, { image, sameProduct: true })
            if (listing) listings.unshift(listing)
          }
        } catch (cause) { warnings.push(cause.message); if (cause.code) errorCodes.add(cause.code) }
      }
      const unique = [...new Map(listings.reverse().map(row => [row.id, row])).values()]
      const model = identity(item.title)
      return {
        id: 'shopping-' + keyFor(item.title), title: item.title, image, category: 'Shopping results',
        identity: { brand: model.brand ?? null, model: model.model ?? null }, specs,
        observed: true, checkedAt, listings: unique.filter(row => row.identity.status === 'exact match'),
        possibleMatches: unique.filter(row => (row.identity.status === 'unverified match' || row.identity.status === 'compatible alternative')).slice(0, 8),
        rejectedCount: unique.filter(row => row.identity.status === 'variant mismatch').length
      }
    }))
    const matched = products[0]?.listings.length ?? 0
    const rejected = products[0]?.rejectedCount ?? 0
    Object.assign(this.diagnostics, { raw: rows.length, matched, rejected })
    log.info({ raw: rows.length, matched, rejected, reasons: products[0]?.possibleMatches.flatMap(row => row.identity.reasons) ?? [] }, '[MATCHING] Candidates processed')
    if (!rows.length) warnings.push('Google Shopping returned no product results.')
    return { products, warnings: [...new Set(warnings)], errorCodes: [...errorCodes] }
  }
}
