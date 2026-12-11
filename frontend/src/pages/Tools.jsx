import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { PriceDrops } from '../components/PriceDrops'
import { Button, Empty, ProductImage, Status } from '../components/ui'
import { api, message, money, useApi, useCompare } from '../services/api'

export function ComparePage() {
  const { ids, toggle } = useCompare()
  const result = useQuery({ queryKey: ['compare', ids], enabled: ids.length > 0, queryFn: async () => (await api.post('/compare', { ids })).data })
  const products = result.data ?? []
  const specs = [...new Set(products.flatMap(item => Object.keys({ ...item.identity, ...item.specs })))]
  return <div className="container page"><h1>Compare products</h1><p className="muted">Add up to four products from Discover or Search.</p>
    {!ids.length ? <Empty><Button asChild><Link to="/">Explore products</Link></Button></Empty> : <Status query={result} />}
    {products.length > 0 && <div className="comparison-scroll"><table className="comparison"><thead><tr><th scope="col">Product</th>{products.map(item => <th scope="col" key={item.id}><div className="mini-photo"><ProductImage product={item} /></div><Link to={'/product/' + item.id}>{item.title}</Link><br /><button onClick={() => toggle(item.id)}>Remove</button></th>)}</tr></thead><tbody>
      <tr><th scope="row">Lowest comparable price</th>{products.map(item => <td key={item.id}>{money(item.lowest)}</td>)}</tr>
      <tr><th scope="row">Comparable stores</th>{products.map(item => <td key={item.id}>{item.stores}</td>)}</tr>
      {specs.map(key => <tr key={key}><th scope="row">{key}</th>{products.map(item => <td key={item.id}>{item.specs[key] ?? item.identity[key] ?? 'Not available'}</td>)}</tr>)}
    </tbody></table></div>}
  </div>
}

export function DealsPage() {
  const [category, setCategory] = useState('')
  const [bank, setBank] = useState('')
  const [retailer, setRetailer] = useState('')
  const [page, setPage] = useState(1)
  const filters = new URLSearchParams({ page })
  if (category) filters.set('category', category)
  if (bank) filters.set('bank', bank)
  if (retailer) filters.set('retailer', retailer)
  const result = useApi('/deals?' + filters)
  return <div className="container page"><h1>Deals and offers</h1><p className="muted">Explore offers backed by the catalog. Check payment eligibility before you buy.</p>
    {!category && !bank && !retailer && <PriceDrops />}
    <div className="control-row"><label>Category <select value={category} onChange={event => { setCategory(event.target.value); setPage(1) }}>{['', 'Smartphones', 'Laptops', 'Audio', 'Wearables', 'Fashion'].map(value => <option key={value} value={value}>{value || 'All categories'}</option>)}</select></label><label>Bank <input value={bank} onChange={event => { setBank(event.target.value); setPage(1) }} /></label><label>Retailer <input value={retailer} onChange={event => { setRetailer(event.target.value); setPage(1) }} /></label></div>
    <Status query={result} />
    {result.data?.items.length ? <><div className="cards">{result.data.items.map(offer => <Link className="product-card" key={offer.productId + offer.id} to={'/product/' + offer.productId + '?tab=Offers'}><div className="product-photo"><ProductImage product={offer} /></div><div className="product-copy"><span className="eyebrow">{offer.demo ? 'Sample offer' : offer.retailer}</span><h3>{offer.title}</h3><p>{offer.label}</p><strong>{money(offer.amount)}</strong></div></Link>)}</div><div className="control-row"><Button variant="light" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button variant="light" disabled={page * 12 >= result.data.total} onClick={() => setPage(page + 1)}>Next</Button></div></> : result.isSuccess && <Empty>No offers match these filters.</Empty>}
  </div>
}

export function AssistantPage() {
  const [params] = useSearchParams()
  const ids = useCompare(state => state.ids)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState(null)
  const [fault, setFault] = useState('')
  const [pending, setPending] = useState(false)
  const selected = params.get('product') ? [params.get('product')] : ids
  const prompts = ['Which website has the best deal?', 'Should I buy now or wait?', 'Which offer is applicable to my card?']
  async function ask(event) {
    event.preventDefault()
    setPending(true)
    setFault('')
    setAnswer(null)
    try { setAnswer((await api.post('/ai/shopping-assistant', { question, ...(selected.length ? { ids: selected } : {}) })).data) }
    catch (cause) { setFault(message(cause)) }
    finally { setPending(false) }
  }
  return <div className="container page"><h1><Sparkles /> AI shopping assistant</h1><p className="muted">{selected.length ? 'Using ' + selected.length + ' selected product(s) as context.' : 'Select a product or add products to comparison to include catalog evidence.'}</p><form className="panel stack" onSubmit={ask}>
    <label htmlFor="question">What would you like to know?</label><textarea id="question" required value={question} maxLength={350} onChange={event => setQuestion(event.target.value)} />
    <div className="trending">{prompts.map(prompt => <button type="button" key={prompt} onClick={() => setQuestion(prompt)}>{prompt}</button>)}</div><Button disabled={pending}>{pending ? 'Checking evidence…' : 'Ask assistant'}</Button>
    </form>
    {fault && <p role="alert">{fault}</p>}
    {answer && <div className="panel"><h2>{answer.summary}</h2>{answer.best.map(deal => <p key={deal.product}>{deal.product} · {deal.retailer} · {money(deal.payable)} {deal.source && <a href={deal.source} rel="noreferrer" target="_blank">Source</a>}</p>)}<p>{answer.eligibility}</p><ul>{[...answer.reasons, ...answer.limitations].map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
  </div>
}
