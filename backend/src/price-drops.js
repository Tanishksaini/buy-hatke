import { db } from './config.js'
import { catalog } from './providers/registry.js'
import { matchProduct } from './matching/identity.js'
import { compareListings } from './pricing/price.js'

export async function priceDrops() {
  if (!db) return []
  const listings = await db.retailerListing.findMany({
    where: {
      verified: true, trackingAllowed: true, expiresAt: { gt: new Date() },
      stock: 'in_stock', retailer: { enabled: true }, snapshots: { some: {} }
    },
    select: { id: true, variantId: true, snapshots: { take: 2, orderBy: { observedAt: 'desc' }, select: { observedAt: true, payable: true } } },
    orderBy: { checkedAt: 'desc' },
    take: 100
  })
  const candidates = listings.filter(({ snapshots: [latest, previous] }) => previous && latest.payable < previous.payable)
  const products = new Map(await Promise.all([...new Set(candidates.map(row => row.variantId))].map(async id => [id, await catalog.getProductDetails(id)])))
  const drops = candidates.flatMap(({ id, variantId, snapshots: [latest, previous] }) => {
    const product = products.get(variantId)
    if (!product) return []
    const offer = compareListings(product, product.listings, matchProduct).find(row => row.id === id)
    if (!offer?.ranked || offer.pricing.payable !== latest.payable || offer.checkedAt.getTime() !== latest.observedAt.getTime()) return []
    return [{
      id, productId: product.id, title: product.title, image: product.image, retailer: offer.retailer,
      payable: latest.payable, previous: previous.payable, drop: previous.payable - latest.payable, observedAt: latest.observedAt
    }]
  })
  return drops.sort((a, b) => b.drop - a.drop).slice(0, 12)
}
