import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import pino from 'pino'
import { z, ZodError } from 'zod'
import { auth, authenticate } from './auth.js'
import { db, demo, error, origin } from './config.js'
import { catalog, providers, shopping, shoppingConfigured } from './providers/registry.js'
import { parseRetailerUrl } from './providers/url.js'
import { isRetailerShortLink } from './providers/short-url.js'
import { compareListings } from './pricing/price.js'
import { matchProduct } from './matching/identity.js'
import { changes, getObservedProduct, getSearch, startSearch } from './search.js'
import { shoppingSummary } from './assistant.js'
import { priceDrops } from './price-drops.js'
import { account, admin } from './personal.js'
import { getQuickCommerceItem, itemInput, quickCommerceConfig, searchInput, searchQuickCommerce } from './providers/quick-commerce.js'

const app = express()
const logger = pino()
const query = z.string().trim().min(1).max(350)
const ids = z.array(z.string().min(1).max(100)).min(1).max(4)
const preferences = z.object({ bank: z.string().max(60).optional(), method: z.string().max(60).optional(), codes: z.array(z.string().max(50)).max(10).optional() })
async function product(id) {
  const found = await catalog.getProductDetails(id)
  if (!found) throw error(404, 'Product unavailable')
  return found
}
async function comparison(id, payment) {
  const item = await product(id)
  const listings = compareListings(item, item.listings, matchProduct, payment)
  const ranked = listings.filter(listing => listing.ranked)
  return { ...item, listings, lowest: ranked[0]?.pricing.payable ?? null, highest: ranked.at(-1)?.pricing.payable ?? null, stores: new Set(ranked.map(listing => listing.retailer)).size }
}
app.disable('x-powered-by')
app.use(helmet(), cors({ origin, credentials: true }), express.json({ limit: '24kb' }), cookieParser())
app.use((req, res, next) => {
  req.id = randomUUID()
  res.set('X-Request-ID', req.id)
  res.set('Cache-Control', 'no-store')
  next()
})
app.use('/api', rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false, handler: (req, res) => res.status(429).json({ error: 'Too many requests', requestId: req.id }) }))
app.get('/api/health', (_req, res) => {
  if (process.env.VERCEL_GIT_COMMIT_SHA) res.set('X-PricePilot-Commit', process.env.VERCEL_GIT_COMMIT_SHA)
  res.json({ status: 'ok', demo, quickCommerce: quickCommerceConfig, accounts: Boolean(db && process.env.JWT_SECRET?.length >= 32), googleClientId: db ? process.env.GOOGLE_CLIENT_ID ?? null : null, providers: providers.map(([name]) => name) })
})
app.use('/api/quick-commerce', rateLimit({ windowMs: 60000, limit: 6 }))
app.post('/api/quick-commerce/search', async (req, res) => {
  res.json(await searchQuickCommerce(searchInput.parse(req.body)))
})
app.post('/api/quick-commerce/item', async (req, res) => {
  res.json(await getQuickCommerceItem(itemInput.parse(req.body)))
})
app.use('/api/auth', rateLimit({ windowMs: 60000, limit: 24 }), auth)
app.get('/api/catalog', async (_req, res) => res.json(await catalog.searchProducts('')))
app.get('/api/search/suggestions', async (req, res) => {
  const term = query.parse(req.query.q)
  res.json((await catalog.searchProducts(term)).slice(0, 6).map(({ id, title, subtitle, image }) => ({ id, title, subtitle, image })))
})
app.post('/api/search', (req, res, next) => {
  if (req.headers.authorization) return authenticate(req, res, next)
  next()
}, (req, res) => res.status(202).json(startSearch(query.parse(req.body.query), req.user?.id)))
app.get('/api/search/:id', (req, res) => res.json(getSearch(req.params.id)))
app.get('/api/search/:id/events', (req, res) => {
  const { id } = req.params
  const state = getSearch(id)
  res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
  const send = current => {
    res.write('data: ' + JSON.stringify(current) + '\n\n')
    if (current.complete) res.end()
  }
  const timer = setTimeout(() => res.end(), 40000)
  changes.on(id, send)
  res.on('close', () => { clearTimeout(timer); changes.off(id, send) })
  send(state)
})
app.get('/api/search/:searchId/comparison/:productId', (req, res) => {
  const item = getObservedProduct(req.params.searchId, req.params.productId)
  const listings = [...item.listings].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))
  const priced = listings.filter(row => row.price !== null)
  const lowestPrice = priced[0]?.price ?? null
  const highestPrice = priced.at(-1)?.price ?? null
  const totalStores = new Set(priced.map(row => new URL(row.url).hostname.replace(/^www\./, ''))).size
  logger.info({ searchId: req.params.searchId, listings: listings.length, totalStores }, '[PRICING] Comparison calculated')
  res.json({
    success: true, status: 'completed',
    product: { id: item.id, title: item.title, brand: item.identity.brand, model: item.identity.model, variant: item.title, image: item.image, specs: item.specs },
    comparison: { currency: 'INR', lowestPrice, highestPrice, potentialSavings: totalStores > 1 ? highestPrice - lowestPrice : null, totalStores },
    listings, possibleMatches: item.possibleMatches, lastCheckedAt: item.checkedAt,
    providers: ['Google Shopping'], warnings: [...item.warnings, ...(!priced.length ? ['Google Shopping did not provide a comparable INR price for this variant.'] : [])]
  })
})
if (process.env.NODE_ENV !== 'production') {
  app.get('/api/dev/providers', (req, res) => {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) || req.get('x-forwarded-for')) throw error(404, 'Route unavailable')
    res.json({ demo, shopping: { enabled: Boolean(shopping), keyConfigured: shoppingConfigured, ...(shopping?.diagnostics ?? {}) } })
  })
}
app.post('/api/products/resolve-url', async (req, res) => {
  let reference
  const input = query.parse(req.body.url)
  if (isRetailerShortLink(input)) return res.status(202).json(startSearch(input))
  try { reference = parseRetailerUrl(input) } catch (cause) { throw error(400, cause.message, cause.code || 'INVALID_URL') }
  const item = await catalog.resolveProduct(reference)
  if (!item) return res.status(202).json(startSearch(input))
  res.json(item)
})
app.get('/api/products/:id', async (req, res) => res.json(await comparison(req.params.id)))
app.get('/api/products/:id/compare', async (req, res) => res.json(await comparison(req.params.id, preferences.parse(req.query))))
app.get('/api/products/:id/offers', async (req, res) => {
  const item = await comparison(req.params.id)
  res.json(item.listings.filter(listing => listing.verified).flatMap(listing => listing.offers.filter(offer => offer.verified && (!offer.expiresAt || Date.parse(offer.expiresAt) > Date.now()))))
})
app.get('/api/products/:id/price-history', async (req, res) => {
  await product(req.params.id)
  const days = z.enum(['7', '30', '90', '180', '365']).default('30').parse(req.query.days)
  const snapshots = db ? await db.priceSnapshot.findMany({
    where: { listing: { variantId: req.params.id, trackingAllowed: true }, observedAt: { gte: new Date(Date.now() - Number(days) * 86400000) } },
    orderBy: { observedAt: 'asc' }, include: { listing: { select: { retailer: { select: { name: true } } } } }, take: 5000
  }) : []
  res.json(snapshots.map(row => ({ retailer: row.listing.retailer.name, observedAt: row.observedAt, payable: row.payable })))
})
app.get('/api/products/:id/alternatives', async (req, res) => {
  const item = await product(req.params.id)
  res.json((await catalog.searchProducts(item.category)).filter(candidate => candidate.id !== item.id).slice(0, 6))
})
app.post('/api/compare', async (req, res) => res.json(await Promise.all([...new Set(ids.parse(req.body.ids))].map(id => comparison(id)))))
app.post('/api/ai/shopping-assistant', rateLimit({ windowMs: 60000, limit: 12 }), async (req, res) => {
  const question = query.parse(req.body.question)
  const selected = req.body.ids ? ids.parse(req.body.ids) : []
  const products = await Promise.all(selected.map(id => comparison(id)))
  res.json(await shoppingSummary(products, question))
})
app.get('/api/deals/price-drops', async (_req, res) => res.json(await priceDrops()))
app.get('/api/deals', async (req, res) => {
  const filters = z.object({ category: z.string().max(80).optional(), retailer: z.string().max(80).optional(), bank: z.string().max(60).optional(), page: z.coerce.number().int().min(1).max(50).default(1) }).parse(req.query)
  const products = await catalog.searchProducts(filters.category ?? '')
  const deals = products.flatMap(item => compareListings(item, item.listings, matchProduct).flatMap(listing => {
    if (listing.identity.status !== 'exact match' || !listing.verified || (filters.retailer && listing.retailer !== filters.retailer)) return []
    return listing.offers.filter(offer => offer.verified && (!offer.expiresAt || Date.parse(offer.expiresAt) > Date.now()) && (!filters.bank || offer.bank === filters.bank))
      .map(offer => ({ ...offer, productId: item.id, title: item.title, image: item.image, retailer: listing.retailer, demo: listing.demo }))
  }))
  res.json({ total: deals.length, items: deals.slice((filters.page - 1) * 12, filters.page * 12) })
})
app.post('/api/affiliate/click', async (req, res) => {
  const { productId, listingId } = z.object({ productId: z.string(), listingId: z.string() }).parse(req.body)
  const item = await product(productId)
  const listing = item.listings.find(entry => entry.id === listingId)
  if (!listing?.url) throw error(404, 'Store link unavailable')
  const target = parseRetailerUrl(listing.url)
  if (db) await db.affiliateClick.create({ data: { listingId } })
  res.json({ url: target.url })
})
app.use('/api', account)
app.use('/api/admin', authenticate, (req, _res, next) => {
  if (req.user.role !== 'admin') throw error(403, 'Administrator access required')
  next()
}, admin)
app.use((req, res) => res.status(404).json({ error: 'Route unavailable', requestId: req.id }))
app.use((cause, req, res, _next) => {
  const status = cause instanceof ZodError ? 400 : cause.code === 'P2002' ? 409 : cause.code === 'P2025' ? 404 : cause.status ?? 500
  if (status >= 500) logger.error({ requestId: req.id, type: cause.name, code: cause.code }, 'Request failed')
  res.status(status).json({ error: cause instanceof ZodError ? 'Invalid request' : status === 409 ? 'Record already exists' : status === 500 ? 'Internal server error' : cause.code === 'P2025' ? 'Record unavailable' : cause.message, ...(cause.status && cause.code ? { code: cause.code } : {}), requestId: req.id })
})
export { app }
export default app
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(Number(process.env.PORT || 4000), '0.0.0.0', () => logger.info({ demo }, 'PricePilot API listening'))
}
