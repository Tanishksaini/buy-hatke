import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { db } from '../config.js'
import { parseRetailerUrl } from './url.js'
import { matchProduct } from '../matching/identity.js'

const key = z.string().regex(/^[a-zA-Z0-9_/-]{1,100}$/)
const paise = z.number().int().min(0).max(2147483647)
const name = z.string().trim().min(1).max(140)
const identity = z.object({
  brand: name, category: name, condition: z.enum(['new', 'used', 'refurbished']), model: name.optional(),
  mpn: name.optional(), gtin: z.string().regex(/^\d{8,14}$/).optional(),
  storage: name.optional(), ram: name.optional(), colour: name.optional(), size: name.optional(),
  quantity: z.number().int().min(1).optional(), region: name.optional(), warrantyType: name.optional()
})
const offer = z.object({
  id: key, label: name, verified: z.boolean(), kind: z.enum(['instant', 'cashback', 'exchange', 'emi']),
  amount: paise, maximum: paise.optional(), minimum: paise.optional(), expiresAt: z.string().datetime().optional(),
  code: name.optional(), bank: name.optional(), method: name.optional(), membership: name.optional(),
  firstOrder: z.boolean().optional(), conditional: z.boolean().optional(), stackable: z.boolean().optional(), exclusiveGroup: name.optional()
})
const listing = z.object({
  externalId: name, url: z.string().url(), verified: z.boolean(), price: paise, shipping: paise.nullable(), fees: paise.optional(),
  mrp: paise.optional(), stock: z.enum(['in_stock', 'out_of_stock', 'unknown']), identity, trackingAllowed: z.boolean().default(false),
  checkedAt: z.string().datetime(), expiresAt: z.string().datetime(), offers: z.array(offer).max(50).default([])
})
const schema = z.array(z.object({
  productId: key, variantId: key, brandId: key, categoryId: key, title: name, subtitle: name.optional(),
  image: z.string().url().refine(value => new URL(value).protocol === 'https:').optional(),
  identity, specs: z.record(z.string().max(300)).default({}), listings: z.array(listing).max(100)
})).max(10000)

async function importFeed(path) {
  if (!db || !path) throw new Error('A feed path and live DATABASE_URL are required')
  const data = schema.parse(JSON.parse(await readFile(path, 'utf8')))
  for (const item of data) {
    await db.$transaction(async tx => {
      await tx.brand.upsert({ where: { id: item.brandId }, create: { id: item.brandId, name: item.identity.brand }, update: {} })
      await tx.category.upsert({ where: { id: item.categoryId }, create: { id: item.categoryId, name: item.identity.category }, update: {} })
      const product = { title: item.title, image: item.image, brandId: item.brandId, categoryId: item.categoryId }
      await tx.product.upsert({ where: { id: item.productId }, create: { id: item.productId, ...product }, update: product })
      const variant = { productId: item.productId, subtitle: item.subtitle, identity: item.identity, specs: item.specs }
      await tx.productVariant.upsert({ where: { id: item.variantId }, create: { id: item.variantId, ...variant }, update: variant })
      for (const entry of item.listings) {
        const target = parseRetailerUrl(entry.url)
        const checkedAt = new Date(entry.checkedAt)
        const expiresAt = new Date(entry.expiresAt)
        if (checkedAt > new Date() || expiresAt <= checkedAt) throw new Error('Invalid observation window')
        if (target.id && target.id !== entry.externalId) throw new Error('Retailer URL and listing identifier disagree')
        const retailerId = target.domain
        await tx.retailer.upsert({ where: { id: retailerId }, create: { id: retailerId, name: target.retailer, domain: target.domain }, update: {} })
        const key = { retailerId, externalId: entry.externalId }
        const id = retailerId + ':' + entry.externalId
        const previous = await tx.retailerListing.findUnique({ where: { retailerId_externalId: key } })
        if (previous && previous.variantId !== item.variantId) throw new Error('Listing already assigned to another variant')
        if (previous && previous.checkedAt > checkedAt) continue
        const { offers, ...details } = entry
        const values = { ...details, retailerId, variantId: item.variantId, url: target.url, checkedAt, expiresAt }
        await tx.retailerListing.upsert({ where: { retailerId_externalId: key }, create: { id, ...values }, update: values })
        const match = matchProduct(item.identity, entry.identity)
        const matchId = 'feed:' + id
        await tx.productMatch.upsert({ where: { id: matchId }, create: { id: matchId, listingId: id, ...match }, update: match })
        await tx.offer.deleteMany({ where: { listingId: id, id: { notIn: offers.map(deal => id + ':' + deal.id) } } })
        for (const deal of offers) {
          const { id: offerKey, ...details } = deal
          const offerId = id + ':' + offerKey
          const record = { listingId: id, details, expiresAt: details.expiresAt ? new Date(details.expiresAt) : null }
          await tx.offer.upsert({ where: { id: offerId }, create: { id: offerId, ...record }, update: record })
        }
      }
    })
  }
  console.log('Imported licensed catalog variants:', data.length)
}
try { await importFeed(process.argv[2]) } finally { await db?.$disconnect() }
