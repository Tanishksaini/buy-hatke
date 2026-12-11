import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import pino from 'pino'
import { catalog, providers, shopping } from './providers/registry.js'
import { identifyFromPage, metadataEnabled } from './providers/product-metadata.js'
import { parseRetailerUrl } from './providers/url.js'
import { isRetailerShortLink, resolveRetailerShortLink } from './providers/short-url.js'
import { db, demo, error, redis } from './config.js'

const logger = pino()
const jobs = new Map()
export const changes = new EventEmitter().setMaxListeners(0)
const pending = new Map()
const ttl = 20 * 60_000
setInterval(() => {
  for (const [id, job] of jobs) if (job.expires <= Date.now()) jobs.delete(id)
}, 60000).unref()

export function getSearch(id) {
  const job = jobs.get(id)
  if (!job || job.expires <= Date.now()) throw error(404, 'Search expired. Run the search again for fresh prices.')
  return job.state
}

export function getObservedProduct(searchId, id) {
  const state = getSearch(searchId)
  const product = jobs.get(searchId).products.get(id)
  if (!product?.observed) throw error(404, 'Shopping comparison unavailable.')
  return { ...product, warnings: state.warnings, reference: state.resolvedProduct }
}

function update(job, patch) {
  Object.assign(job.state, patch)
  changes.emit(job.state.id, job.state)
}

function bounded(key, operation) {
  if (pending.has(key)) return pending.get(key)
  if (pending.size >= 12) throw error(503, 'Search is busy. Try again in a moment.')
  const promise = Promise.resolve().then(operation).finally(() => pending.delete(key))
  pending.set(key, promise)
  return promise
}

async function run(job, query, reference, shortLink) {
  const results = new Map()
  const warnings = new Set()
  const unavailable = new Set()
  const errorCodes = new Set()
  const publish = () => update(job, { results: [...results.values()].map(item => {
    if (!item.observed) return item
    const { listings, possibleMatches, ...card } = item
    return { ...card, observationCount: listings.length, searchId: job.state.id }
  }), warnings: [...warnings], errorCodes: [...errorCodes], unavailable: [...unavailable] })

  const check = async (name, operation) => {
    const start = Date.now()
    let success = true
    try {
      const output = await operation()
      for (const item of output.products) results.set(item.id, item)
      for (const warning of output.warnings ?? []) warnings.add(warning)
      for (const code of output.errorCodes ?? []) errorCodes.add(code)
      job.products = results
    } catch (cause) {
      success = false
      unavailable.add(name)
      if (typeof cause.code === 'string' && cause.code.startsWith('PROVIDER_')) errorCodes.add(cause.code)
      warnings.add(cause.status ? cause.message : name + ' is currently unavailable.')
      logger.warn({ searchId: job.state.id, provider: name, code: cause.code, type: cause.name }, 'Search provider failed')
    } finally {
      void db?.providerRequestLog.create({ data: { provider: name, success, durationMs: Date.now() - start } })
        .catch(cause => logger.warn({ code: cause.code }, 'Provider diagnostics could not be saved'))
      publish()
    }
  }

  if (shortLink) {
    update(job, { stage: 'Resolving retailer short link' })
    try {
      reference = await bounded('redirect:' + shortLink, () => resolveRetailerShortLink(shortLink))
      logger.info({ searchId: job.state.id, host: new URL(shortLink).hostname, finalUrl: reference.url }, '[URL_RESOLVER] Short link resolved')
    } catch (cause) {
      errorCodes.add('URL_RESOLUTION_FAILED')
      warnings.add('This short link could not be resolved. Paste the full retailer product link or search by product name.')
      logger.warn({ searchId: job.state.id, host: new URL(shortLink).hostname, reason: cause.message }, '[URL_RESOLVER] Short link failed')
    }
  }
  if (reference) {
    update(job, { resolvedProduct: reference })
    logger.info({ searchId: job.state.id, retailer: reference.domain }, '[URL_RESOLVER] Retailer identified')
    if (reference.id) logger.info({ searchId: job.state.id, retailer: reference.domain, identifier: reference.id }, '[URL_RESOLVER] Product identifier extracted')
    update(job, { stage: 'Identifying product from retailer link' })
    let identified
    await check('Catalog', async () => {
      identified = await catalog.resolveProduct(reference)
      return { products: identified ? [identified] : [] }
    })
    let evidence
    async function publishIdentification(item, method) {
      if (!item) return
      evidence = item
      update(job, { identifiedProduct: item })
      logger.info({ searchId: job.state.id, method, title: item.title }, '[PRODUCT] Product identification completed')
    }
    if (identified) await publishIdentification(identified, 'approved catalog')
    if (!evidence && !demo && metadataEnabled(reference)) {
      try {
        const metadata = await bounded('metadata:' + reference.url, () => identifyFromPage(reference))
        await publishIdentification(metadata, metadata?.extractionMethod)
      } catch (cause) {
        logger.info({ searchId: job.state.id, retailer: reference.domain, reason: cause.message }, '[PRODUCT] Retailer metadata unavailable')
        warnings.add('The retailer page did not provide accessible product metadata.')
        publish()
      }
    }
    if (!evidence && shopping) {
      await check('Google Search identification', async () => {
        const title = await bounded('identify:' + reference.domain + ':' + (reference.id || new URL(reference.url).pathname), () => shopping.identify(reference))
        if (title) await publishIdentification({ title, image: null, specs: {}, extractionMethod: 'Google Search' }, 'Google Search')
        return { products: [] }
      })
    }
    if (shopping && evidence) {
      await check('Google Shopping', async () => {
        const title = [evidence.title, identified?.subtitle].filter(Boolean).join(' ')
        const searchQuery = [evidence.identity?.brand, evidence.identity?.model]
          .filter(value => value && !title.toLowerCase().includes(value.toLowerCase()))
          .concat(title).join(' ')
        update(job, { stage: 'Searching retailers for the identified product' })
        const output = await bounded('shopping:exact:' + searchQuery, () => shopping.discover(searchQuery, title))
        update(job, { stage: 'Preparing comparison' })
        return { ...output, products: output.products.map((item, index) => index === 0 ? {
          ...item, image: item.image || evidence.image, specs: { ...evidence.specs, ...item.specs }
        } : item) }
      })
    } else if (!evidence && shopping) {
      errorCodes.add('PRODUCT_IDENTIFICATION_FAILED')
      warnings.add('The product could not be identified from this link. Enter the product name and variant to search.')
    }
  } else if (!shortLink) {
    update(job, { stage: 'Discovering products and retailer prices' })
    await Promise.all(providers.map(([name, provider]) => check(name, () => bounded(name + ':' + query.toLowerCase(), async () => (
      provider === shopping ? shopping.discover(query) : { products: await provider.searchProducts(query) }
    )))))
  }
  if (!shopping && !demo) {
    errorCodes.add('PROVIDER_NOT_CONFIGURED')
    warnings.add('Live shopping requires SERPAPI_API_KEY on the backend.')
  }
  if (!results.size && !errorCodes.size) errorCodes.add('NO_MATCHING_PRODUCTS')
  if (!results.size && !warnings.size) warnings.add('No matching products found. Try the full product name and variant.')
  publish()
  update(job, { stage: 'Complete', complete: true })
  logger.info({ searchId: job.state.id, resultCount: results.size, unavailable: [...unavailable] }, '[SEARCH] Response returned')
}

export function startSearch(query, userId) {
  let reference
  let shortLink
  const input = query.includes('://') ? query : 'https://' + query
  if (/^[a-z][a-z\d+.-]*:/i.test(query) || /^(www\.|[\w.-]+\.[a-z]{2,}\/)/i.test(query)) {
    try {
      if (isRetailerShortLink(input)) shortLink = input
      else reference = parseRetailerUrl(input)
    } catch (cause) { throw error(400, cause.message, cause.code || 'INVALID_URL') }
  }
  if (jobs.size >= 1000) throw error(503, 'Search capacity reached')
  const id = randomUUID()
  const job = { expires: Date.now() + ttl, products: new Map(), state: { id, stage: 'Identifying query', results: [], warnings: [], errorCodes: [], unavailable: [], complete: false } }
  jobs.set(id, job)
  logger.info({ searchId: id, inputType: reference || shortLink ? 'url' : 'text', inputUrl: shortLink ? new URL(shortLink).origin + new URL(shortLink).pathname : reference?.url }, '[SEARCH] Request received')
  setImmediate(async () => {
    try { await run(job, query, reference, shortLink) }
    catch (cause) {
      logger.error({ searchId: id, type: cause.name }, 'Search orchestration failed')
      update(job, { stage: 'Search unavailable', complete: true, warnings: ['Search failed. Please try again.'] })
    }
    if (db) void db.searchHistory.create({ data: { query: reference?.domain ?? (shortLink ? new URL(shortLink).hostname : query), resultCount: job.state.results.length, userId } })
      .catch(cause => logger.warn({ code: cause.code }, 'Search history could not be saved'))
    if (redis && !reference && !shortLink) {
      const items = job.state.results.filter(item => !item.observed)
      if (items.length) void redis.pipeline(items.map(item => ['zincrby', 'popular-variants', 1, item.id])).exec()
        .then(outputs => { if (outputs?.some(([fault]) => fault)) logger.warn('Redis popularity update failed') })
        .catch(() => logger.warn('Redis is unavailable for popularity updates'))
    }
  })
  return job.state
}
