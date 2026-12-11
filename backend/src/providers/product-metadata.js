import { request } from 'node:https'
import { lookup } from 'node:dns/promises'
import { createHash } from 'node:crypto'
import { load } from 'cheerio'
import { publicAddress } from './short-url.js'
import { parseRetailerUrl } from './url.js'

const permitted = new Set((process.env.PRODUCT_METADATA_HOSTS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean))
const limit = 2 * 1024 * 1024
const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 300) || null : null
const named = value => text(value?.name ?? value)
const isProduct = value => [value?.['@type']].flat().some(type => typeof type === 'string' && /(^|\/)Product$/.test(type))
const flatten = value => Array.isArray(value) ? value.flatMap(flatten) : value && typeof value === 'object' ? [value, ...flatten(value['@graph']), ...flatten(value.mainEntity)] : []
const imageUrl = (value, base) => {
  try {
    const url = new URL(value?.url ?? value, base)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function extractMetadata(html, reference) {
  const $ = load(html)
  if ($('form[action*="captcha" i], #captchacharacters, form[name="signIn"]').length) return null
  const canonical = $('link[rel="canonical"]').attr('href')
  if (canonical) {
    try {
      const target = parseRetailerUrl(new URL(canonical, reference.url).href)
      if (target.domain !== reference.domain || (reference.id && reference.id !== target.id)
        || (!reference.id && new URL(target.url).pathname.replace(/\/$/, '') !== new URL(reference.url).pathname.replace(/\/$/, ''))) return null
    } catch { return null }
  }
  const products = $('script[type="application/ld+json"]').toArray().flatMap(element => {
    try { return flatten(JSON.parse($(element).text())).filter(isProduct) } catch { return [] }
  })
  const specific = products.find(item => reference.id && [item.sku, item.productID].includes(reference.id))
  const product = specific ?? (products.length === 1 ? products[0] : null)
  const meta = key => text($('meta[property="' + key + '"]').attr('content'))
  const htmlTitle = text($('h1#title, h1[itemprop="name"], #productTitle').first().text())
  const hasProductSignal = Boolean(reference.id || product || meta('og:type') === 'product')
  const title = text(product?.name) ?? (hasProductSignal ? meta('og:title') ?? htmlTitle ?? text($('title').text()) : null)
  if (!title || /^(?:amazon(?:\.[\w.]+)?|flipkart|sign in|robot check|access denied|page not found|sorry[!.]?)$/i.test(title) ||
      /captcha|access denied|page not found|sorry! something went wrong|sign[- ]in/i.test(title)) return null
  const brand = named(product?.brand) ?? meta('product:brand')
  const model = text(product?.model) ?? text(product?.mpn)
  const manufacturer = named(product?.manufacturer)
  const properties = Array.isArray(product?.additionalProperty) ? product.additionalProperty : []
  const specs = Object.fromEntries(properties.slice(0, 30).flatMap(item => {
    const label = text(item?.name)
    const value = text(typeof item?.value === 'number' ? String(item.value) + (item.unitText ? ' ' + item.unitText : '') : item?.value)
    return label && value ? [[label, value]] : []
  }))
  const wattage = title.match(/\b\d{1,4}\s*w(?:atts?)?\b/i)?.[0]
  const connector = title.match(/\b(?:usb[- ]?c|type[- ]?c|slim[- ]?tip|barrel(?: plug)?|\d(?:\.\d+)?\s*[xÃ—]\s*\d(?:\.\d+)?\s*mm)\b/i)?.[0]
  if (wattage) specs.Wattage ??= wattage
  if (connector) specs.Connector ??= connector
  if (manufacturer) specs.Manufacturer = manufacturer
  if (model) specs.Model = model
  const rawImage = [product?.image].flat()[0] ?? meta('og:image')
  return {
    id: 'metadata-' + createHash('sha256').update(reference.url).digest('hex').slice(0, 24),
    title, image: rawImage ? imageUrl(rawImage, reference.url) : null, category: 'Identified product',
    identity: { brand, model, manufacturer }, specs,
    reference, extractionMethod: product ? 'Schema.org Product' : meta('og:title') ? 'Open Graph' : 'HTML title'
  }
}

export function metadataEnabled(reference) {
  return permitted.has(new URL(reference.url).hostname)
}

export async function identifyFromPage(reference) {
  const url = new URL(reference.url)
  if (url.protocol !== 'https:' || !metadataEnabled(reference)) return null
  const signal = AbortSignal.timeout(5500)
  const address = await publicAddress(url, lookup, signal)
  const html = await new Promise((resolve, reject) => {
    const req = request(url, {
      method: 'GET', agent: false, family: 4, autoSelectFamily: false, signal,
      headers: { accept: 'text/html', 'user-agent': 'PricePilot/1.0' },
      lookup: (_host, _options, callback) => callback(null, address, 4)
    }, res => {
      if (res.statusCode !== 200 || !/^text\/html\b/i.test(res.headers['content-type'] ?? '') || res.headers['content-encoding'] || Number(res.headers['content-length']) > limit) {
        reject(new Error('Retailer HTML unavailable (HTTP ' + res.statusCode + ').'))
        res.destroy()
        return
      }
      const chunks = []
      let size = 0
      res.on('data', chunk => {
        size += chunk.length
        if (size > limit) res.destroy(new Error('Retailer HTML exceeded the response limit.'))
        else chunks.push(chunk)
      })
      res.on('error', reject)
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    })
    req.on('error', reject)
    req.end()
  })
  return extractMetadata(html, reference)
}
