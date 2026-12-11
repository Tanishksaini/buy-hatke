import { BaseProvider } from './catalog.js'
import { parseRetailerUrl } from './url.js'
import { db } from '../config.js'

const include = { product: { include: { category: true } }, listings: { include: { retailer: true, offers: { include: { coupon: true } } } } }

function map(row) {
  if (!row) return null
  return {
    id: row.id, title: row.product.title, image: row.product.image, category: row.product.category.name,
    subtitle: row.subtitle, identity: row.identity, specs: row.specs,
    listings: row.listings.flatMap(listing => {
      try {
        if (!listing.retailer.enabled || parseRetailerUrl(listing.url).domain !== listing.retailer.domain) return []
      } catch { return [] }
      return [{
        ...listing, retailer: listing.retailer.name,
        verified: listing.verified && Boolean(listing.expiresAt && listing.expiresAt > new Date()),
        offers: listing.offers.map(offer => ({ ...offer.details, id: offer.id, expiresAt: offer.expiresAt, code: offer.coupon?.code ?? offer.details.code }))
      }]
    })
  }
}

export class DatabaseProvider extends BaseProvider {
  async searchProducts(query) {
    const filter = query.match(/\bunder\s+₹?\s*([\d,]+)/i)
    const words = query.replace(filter?.[0] ?? /$^/, '').trim().split(/\s+/).filter(Boolean).slice(0, 12)
    const budget = filter ? Number(filter[1].replaceAll(',', '')) * 100 : null
    const rows = await db.productVariant.findMany({
      where: {
        AND: words.map(word => ({ OR: [
          { product: { title: { contains: word, mode: 'insensitive' } } },
          { product: { category: { name: { contains: word, mode: 'insensitive' } } } },
          { subtitle: { contains: word, mode: 'insensitive' } }
        ] })),
        ...(budget !== null ? { listings: { some: { price: { lte: Math.min(budget, 2147483647) }, retailer: { enabled: true } } } } : {})
      }, take: 50, orderBy: { id: 'asc' }, include
    })
    return rows.map(map)
  }
  async getProductDetails(id) { return map(await db.productVariant.findUnique({ where: { id }, include })) }
  async resolveProduct(reference) {
    const row = await db.retailerListing.findFirst({
      where: { retailer: { domain: reference.domain, enabled: true }, ...(reference.id ? { externalId: reference.id } : { url: reference.url }) }
    })
    return row ? this.getProductDetails(row.variantId) : null
  }
}
