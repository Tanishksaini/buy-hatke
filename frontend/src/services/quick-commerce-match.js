function words(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/['’]/g, '')
    .replace(/(\d)(gb|tb|kg|mg|ml|g|l)\b/g, '$1 $2')
    .match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) ?? []
}

function title(offer) {
  const tokens = words(offer.name)
  const brand = words(offer.brand)
  if (brand.length && brand.every((word, index) => word === tokens[index])) return tokens.slice(brand.length).join(' ')
  return tokens.join(' ')
}

function quantity(offer) {
  return words(offer.quantity).join(' ').replace(/^1 pack (?=\d)/, '')
}

export function sameQuickCommerceVariant(selected, offer) {
  const selectedQuantity = quantity(selected)
  const offerQuantity = quantity(offer)
  if (selectedQuantity && offerQuantity && selectedQuantity !== offerQuantity) return false
  if (selected.retailer === offer.retailer && selected.id === offer.id) return true
  if (selected.gtin && offer.gtin) return selected.gtin === offer.gtin
  const brand = words(selected.brand).join(' ')
  return Boolean(brand && brand === words(offer.brand).join(' ')
    && selectedQuantity && selectedQuantity === offerQuantity
    && !/^(?:1 )?(?:units?|pieces?|packs?|pcs?|each|count)$/.test(selectedQuantity)
    && title(selected) && title(selected) === title(offer))
}

export function quickCommerceCandidates(query, offers) {
  const required = [...new Set(words(query))]
  const candidates = []
  for (const offer of offers) {
    const tokens = new Set(words([offer.brand, offer.name, offer.quantity].join(' ')))
    if (required.every(word => tokens.has(word)) && !candidates.some(item => sameQuickCommerceVariant(item, offer))) {
      candidates.push(offer)
    }
  }
  return candidates
}

const availabilityRank = { true: 0, null: 1, false: 2 }

export function topQuickCommerceRetailers(matches) {
  const ordered = [...matches].sort((a, b) =>
    availabilityRank[a.available ?? 'null'] - availabilityRank[b.available ?? 'null']
    || (a.price ?? Infinity) - (b.price ?? Infinity))
  const retailers = new Set()
  const result = []
  for (const offer of ordered) {
    if (retailers.has(offer.retailer)) continue
    retailers.add(offer.retailer)
    result.push(offer)
    if (result.length === 3) break
  }
  return result
}
