import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { error } from '../config.js'
import { parseRetailerUrl } from './url.js'

function readLocalKey() {
  try {
    return readFileSync(new URL('../../quickcommerce.local.key', import.meta.url), 'utf8').trim()
  } catch (cause) {
    if (cause.code !== 'ENOENT') throw cause
    return undefined
  }
}

const dashboardKey = process.env.QUICKCOMMERCE_API_KEY?.trim()
const alternateKey = process.env.QUICKCOMMERCE_SERVER_KEY?.trim()
const apiKey = process.env.VERCEL
  ? dashboardKey || alternateKey
  : alternateKey ?? (readLocalKey() || dashboardKey)
export const searchPlatforms = [
  'Amazon', 'Flipkart', 'BlinkIt', 'Zepto', 'Swiggy', 'BigBasket', 'DMart', 'JioMart', 'Minutes',
  'Nykaa', 'Myntra', 'Meesho', 'Ajio', 'MyntraNow', 'Tira', 'FirstCry'
]
const maxSearchPlatforms = 3
const defaultPlatforms = searchPlatforms.slice(0, maxSearchPlatforms)
const itemOnlyPlatforms = ['Croma', 'RelianceDigital', 'Vivo', 'OnePlus']
const locations = {
  bengaluru: { label: 'Koramangala, Bengaluru', lat: 12.9352, lon: 77.6245, pincode: '560034' },
  delhi: { label: 'Connaught Place, New Delhi', lat: 28.6315, lon: 77.2167, pincode: '110001' },
  mumbai: { label: 'Bandra West, Mumbai', lat: 19.0596, lon: 72.8295, pincode: '400050' }
}
export const quickCommerceConfig = apiKey ? {
  platforms: searchPlatforms,
  defaultPlatforms,
  maxSearchPlatforms,
  locations: Object.entries(locations).map(([id, { label, pincode }]) => ({ id, label, pincode }))
} : null

const locationId = z.enum(Object.keys(locations)).default('bengaluru')
const itemId = z.string().trim().min(1).max(250)
export const searchInput = z.object({
  query: z.string().trim().min(1).max(350),
  location: locationId,
  platforms: z.array(z.enum(searchPlatforms)).min(1).max(maxSearchPlatforms).default(defaultPlatforms),
  page: z.number().int().min(1).max(50).default(1)
})
export const itemInput = z.object({
  id: itemId,
  retailer: z.enum([...searchPlatforms, ...itemOnlyPlatforms]),
  location: locationId
})

async function request(endpoint, parameters) {
  if (!apiKey) throw error(503, 'QuickCommerceAPI is not configured.')
  let response
  try {
    const url = new URL(`https://api.quickcommerceapi.com/v1/${endpoint}`)
    url.search = new URLSearchParams(parameters).toString()
    response = await fetch(url, {
      headers: { 'X-API-Key': apiKey },
      redirect: 'error',
      signal: AbortSignal.timeout(25000)
    })
  } catch {
    throw error(502, 'QuickCommerceAPI did not respond. Try again shortly.')
  }
  if (response.status === 401 || response.status === 403) throw error(503, 'QuickCommerceAPI rejected the backend API key.')
  if (response.status === 402) throw error(503, 'QuickCommerceAPI credits have run out.', 'QUICKCOMMERCE_CREDITS')
  if (response.status === 429) throw error(429, 'QuickCommerceAPI rate limit reached. Try again shortly.')
  if (response.status === 404 && endpoint === 'item') throw error(404, 'This listing is unavailable at the selected location.')
  if (!response.ok) throw error(502, 'QuickCommerceAPI could not complete this request.')
  const payload = await response.json().catch(() => null)
  if (payload?.status !== 'success' || !payload.data) throw error(502, 'QuickCommerceAPI returned an invalid response.')
  return payload
}

function httpsUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
}

function paise(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const amount = Math.round(Number(value) * 100)
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null
}

function listing(retailer, row) {
  const gtin = String(row.gtin ?? row.ean ?? row.upc ?? '').trim()
  return {
    id: String(row.id ?? row.item_id),
    retailer,
    name: row.name,
    brand: row.brand,
    gtin: /^(?:\d{8}|\d{12,14})$/.test(gtin) ? gtin.padStart(14, '0') : null,
    quantity: row.quantity,
    price: paise(row.offer_price) ?? paise(row.price),
    mrp: paise(row.mrp),
    available: typeof row.available === 'boolean' ? row.available : null,
    inventory: typeof row.inventory === 'number' && row.inventory >= 0 ? row.inventory : null,
    image: httpsUrl(row.images?.[0]) ?? httpsUrl(row.gallery?.find(entry => entry?.type === 'image')?.url),
    source: httpsUrl(row.deeplink),
    retailerLogo: httpsUrl(row.platform?.icon),
    delivery: typeof row.platform?.sla === 'string' ? row.platform.sla : null
  }
}

function listings(retailer, rows) {
  const byId = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.currency !== 'INR' || !(row.id ?? row.item_id) || typeof row.name !== 'string' || !row.name.trim()) continue
    const item = listing(retailer, row)
    if (!byId.has(item.id)) byId.set(item.id, item)
  }
  return [...byId.values()]
}

function itemFromUrl(query) {
  const url = new URL(query)
  if (url.username || url.password || url.port) return null
  const domain = url.hostname.replace(/^www\./, '')
  const path = url.pathname
  if (domain === 'amazon.in' || domain === 'flipkart.com') {
    return { retailer: domain === 'amazon.in' ? 'Amazon' : 'Flipkart', id: parseRetailerUrl(query).id }
  }
  const patterns = {
    'croma.com': ['Croma', /\/p\/(\d+)(?:\/|$)/],
    'reliancedigital.in': ['RelianceDigital', /\/product\/([\w-]+)(?:\/|$)/],
    'blinkit.com': ['BlinkIt', /\/prid\/(\d+)(?:\/|$)/],
    'zepto.com': ['Zepto', /\/pvid\/([\da-f-]+)(?:\/|$)/i]
  }
  const pattern = Object.hasOwn(patterns, domain) ? patterns[domain] : null
  return pattern && { retailer: pattern[0], id: path.match(pattern[1])?.[1] }
}

export async function searchQuickCommerce({ query, platforms, location, page }) {
  if (/^https?:\/\//i.test(query)) {
    const match = URL.canParse(query) ? itemFromUrl(query) : null
    if (!match?.id || !itemId.safeParse(match.id).success) {
      throw error(400, 'Paste a supported Indian product link or search by product name.')
    }
    const result = await getQuickCommerceItem({ ...match, location })
    return { groups: [{ retailer: match.retailer, offers: result.items, failed: false }], credits: result.credits, nextPage: null, exactLink: true }
  }
  const retailers = [...new Set(platforms)]
  const { lat, lon, pincode } = locations[location]
  const { data, credits_remaining: credits } = await request('groupsearch', {
    q: query, platforms: retailers.join(','), lat, lon, pincode, page
  })
  const groups = retailers.map(retailer => ({
    retailer,
    failed: data.failed_platforms?.includes(retailer) || !Object.hasOwn(data.results ?? {}, retailer),
    offers: listings(retailer, data.results?.[retailer])
  }))
  const nextPage = Number.isInteger(data.next_page) && data.next_page > page && data.next_page <= 50 ? data.next_page : null
  return { groups, credits, nextPage, exactLink: false }
}

export async function getQuickCommerceItem({ retailer, id, location }) {
  const { lat, lon, pincode } = locations[location]
  const { data, credits_remaining: credits } = await request('item', { platform: retailer, item_id: id, lat, lon, pincode })
  const items = listings(retailer, data.items).map(item => {
    const metadata = data.items.find(row => String(row?.item_id ?? row?.id) === item.id)?.metadata
    const specs = Array.isArray(metadata?.specifications) ? metadata.specifications : []
    return {
      ...item,
      specifications: specs.filter(spec => typeof spec?.label === 'string' && typeof spec.value === 'string')
        .map(({ label, value }) => ({ label, value }))
    }
  })
  return { items, credits }
}
