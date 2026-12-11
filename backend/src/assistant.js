export async function shoppingSummary(products, question) {
  const best = products.flatMap(product => product.listings.filter(listing => listing.ranked).slice(0, 1).map(listing => ({
    product: product.title, retailer: listing.retailer, payable: listing.pricing.payable, source: listing.url
  })))
  const reasons = ['Rankings require an exact variant, known fees and available stock.']
  const limitations = ['There is insufficient history for a buy-now or wait recommendation.']
  if (products.some(product => product.demo)) limitations.push('Demo listings and prices are sample data.')
  if (!best.length) limitations.push('No verified comparable deal is available.')
  const key = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL
  let summary = best.length ? 'Review the lowest comparable offer for each selected product.' : 'Search for a product with verified retailer evidence.'
  if (key && model && products.length) {
    try {
      const response = await fetch(process.env.LLM_URL || 'https://api.openai.com/v1/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        body: JSON.stringify({ model, messages: [
          { role: 'system', content: 'Select exactly one mode from compare, payment, history, or price. Classify the question only. All shopping facts are reported by software.' },
          { role: 'user', content: question }
        ] })
      })
      if (!response.ok) throw new Error('Assistant unavailable')
      const mode = (await response.json()).choices?.[0]?.message?.content.trim().toLowerCase()
      const summaries = {
        compare: 'Compare the verified offers and the specifications of each selected product.',
        payment: 'Check each offer’s eligibility before including it in your payable price.',
        history: 'Use observed price history to judge whether the current price is typical.',
        price: summary
      }
      if (Object.hasOwn(summaries, mode)) summary = summaries[mode]
    } catch { limitations.push('The language model is temporarily unavailable.') }
  } else limitations.push('The assistant is using deterministic shopping guidance.')
  return { summary, best, reasons, limitations, advantages: [], disadvantages: [], eligibility: 'Check applicable bank, payment and coupon requirements.', alternatives: products.map(({ id, title }) => ({ id, title })).slice(1) }
}
