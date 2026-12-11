const fields = ['brand', 'model', 'mpn', 'storage', 'ram', 'colour', 'size', 'quantity', 'condition', 'region', 'warrantyType', 'category']
export const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')

export function matchProduct(target, candidate) {
  const conflicts = fields.filter(key => target[key] != null && candidate[key] != null && normalize(target[key]) !== normalize(candidate[key]))
  if (target.gtin && candidate.gtin && target.gtin !== candidate.gtin) conflicts.push('gtin')
  if (conflicts.length) return { status: 'variant mismatch', confidence: 0, reasons: conflicts }
  const gtin = target.gtin && target.gtin === candidate.gtin
  const model = target.brand && normalize(target.brand) === normalize(candidate.brand) && ['model', 'mpn'].some(key => target[key] && normalize(target[key]) === normalize(candidate[key]))
  const missing = fields.filter(key => (target[key] != null) !== (candidate[key] != null))
  if ((gtin || model) && !missing.length && target.condition && candidate.condition) {
    return { status: 'exact match', confidence: 1, reasons: [gtin ? 'GTIN and variant agree' : 'Manufacturer identity and variant agree'] }
  }
  if (gtin || model) return { status: 'probable match', confidence: 0.75, reasons: ['Identity agrees, variant evidence is incomplete'] }
  return { status: 'unverified match', confidence: 0.3, reasons: ['Insufficient manufacturer identifiers'] }
}
