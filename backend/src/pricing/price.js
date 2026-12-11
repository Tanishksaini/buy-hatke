const money = value => Number.isSafeInteger(value) && value >= 0

export function calculatePrice(listing, preferences = {}, now = Date.now()) {
  if (![listing.price, listing.shipping].every(money) || !money(listing.fees ?? 0)) {
    return { payable: null, effective: null, applied: [] }
  }
  const subtotal = listing.price + listing.shipping + (listing.fees ?? 0)
  if (!money(subtotal)) return { payable: null, effective: null, applied: [] }
  const eligible = (listing.offers ?? []).filter(offer =>
    offer.verified && money(offer.amount) &&
    (!offer.expiresAt || Date.parse(offer.expiresAt) > now) &&
    subtotal >= (offer.minimum ?? 0) &&
    (!offer.bank || offer.bank === preferences.bank) &&
    (!offer.method || offer.method === preferences.method) &&
    (!offer.membership || offer.membership === preferences.membership) &&
    (!offer.firstOrder || preferences.firstOrder === true) &&
    (!offer.code || preferences.codes?.includes(offer.code)) &&
    (!offer.conditional || offer.bank || offer.method || offer.membership || offer.firstOrder || offer.code) &&
    ['instant', 'cashback'].includes(offer.kind)
  )
  const amount = offer => Math.min(offer.amount, offer.maximum ?? offer.amount)
  const groups = [eligible.filter(offer => offer.stackable && !offer.exclusiveGroup), ...eligible.map(offer => [offer])]
  const choices = groups.map(applied => {
    const total = kind => applied.filter(offer => offer.kind === kind).reduce((sum, offer) => Math.min(subtotal, sum + amount(offer)), 0)
    const payable = subtotal - total('instant')
    return { payable, effective: Math.max(0, payable - total('cashback')), applied }
  })
  return choices.sort((a, b) => a.payable - b.payable || a.effective - b.effective)[0]
}

export function compareListings(product, listings, match, preferences) {
  return listings.map(listing => {
    const identity = match(product.identity, listing.identity)
    const pricing = calculatePrice(listing, preferences)
    return { ...listing, condition: listing.identity.condition, identity, pricing, ranked: identity.status === 'exact match' && listing.verified && listing.stock === 'in_stock' && pricing.payable !== null }
  }).sort((a, b) => Number(b.ranked) - Number(a.ranked) || (a.pricing.payable ?? Infinity) - (b.pricing.payable ?? Infinity))
}
