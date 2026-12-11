import { normalize } from '../matching/identity.js'
import { parseRetailerUrl } from './url.js'

export class BaseProvider {
  async searchProducts() { return [] }
  async resolveProduct() { return null }
  async getProductDetails() { return null }
  async getOffers() { return [] }
  async checkAvailability() { return null }
}

export class CatalogProvider extends BaseProvider {
  constructor(products) {
    super()
    this.products = products
  }
  async searchProducts(query) {
    const limit = query.match(/\bunder\s+â‚¹?\s*([\d,]+)/i)
    const budget = limit ? Number(limit[1].replaceAll(',', '')) * 100 : Infinity
    const terms = normalize(query.replace(limit?.[0] ?? /$^/, '')).match(/[\p{L}\p{N}]+/gu) ?? []
    return this.products.filter(product => {
      const haystack = normalize([product.title, product.category, product.subtitle, Object.values(product.identity), product.tags].flat().join(' '))
      return terms.every(term => haystack.replace(/(\d)\s+(gb|tb|mm)\b/g, '$1$2').includes(term)) && (budget === Infinity || product.listings.some(listing => listing.price <= budget))
    })
  }
  async resolveProduct(reference) {
    return this.products.find(product => product.listings.some(listing => {
      if (!listing.url) return false
      const candidate = parseRetailerUrl(listing.url)
      return reference.domain === candidate.domain && (reference.id ? reference.id === candidate.id : reference.url === candidate.url)
    })) ?? null
  }
  async getProductDetails(id) { return this.products.find(product => product.id === id) ?? null }
  async getOffers(id) { return (await this.getProductDetails(id))?.listings ?? [] }
  async checkAvailability(id, pincode) {
    if (pincode) return null
    return (await this.getOffers(id)).map(({ retailer, stock }) => ({ retailer, stock }))
  }
}

