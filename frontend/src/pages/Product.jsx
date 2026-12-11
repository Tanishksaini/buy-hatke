import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Bell, ExternalLink, Heart, Share2, ShieldCheck } from 'lucide-react'
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, Empty, ProductCard, ProductImage, Status } from '../components/ui'
import { api, message, money, useApi, useCompare, useSession } from '../services/api'

const tabs = ['Compare prices', 'Price history', 'Offers', 'Specifications', 'AI analysis', 'Alternatives']
const display = value => value || 'Not available'

function History({ id }) {
  const [days, setDays] = useState('30')
  const [store, setStore] = useState('')
  const history = useApi('/products/' + id + '/price-history?days=' + days)
  const stores = [...new Set((history.data ?? []).map(item => item.retailer))]
  const rows = (history.data ?? []).filter(row => row.retailer === (store || stores[0]))
  const values = rows.map(row => row.payable)
  if (history.isPending || history.isError) return <Status query={history} />
  return <div className="panel">
    <div className="control-row"><label>Range <select value={days} onChange={event => { setDays(event.target.value); setStore('') }}>{['7', '30', '90', '180', '365'].map(day => <option key={day} value={day}>{day} days</option>)}</select></label>
      {stores.length > 0 && <label>Retailer <select value={store || stores[0]} onChange={event => setStore(event.target.value)}>{stores.map(name => <option key={name}>{name}</option>)}</select></label>}</div>
    {!rows.length ? <Empty>Price tracking started. More historical data will become available over time.</Empty> : <>
      <div className="metrics"><span>Latest <strong>{money(values.at(-1))}</strong></span><span>Lowest <strong>{money(Math.min(...values))}</strong></span><span>Highest <strong>{money(Math.max(...values))}</strong></span><span>Average <strong>{money(Math.round(values.reduce((a, b) => a + b, 0) / values.length))}</strong></span></div>
      <ResponsiveContainer width="100%" height={275}><LineChart data={rows}><XAxis dataKey="observedAt" tickFormatter={value => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} /><YAxis tickFormatter={money} width={95} /><Tooltip labelFormatter={value => new Date(value).toLocaleString('en-IN')} formatter={value => money(value)} /><Line type="linear" dataKey="payable" stroke="#137c55" strokeWidth={2} /></LineChart></ResponsiveContainer>
    </>}
  </div>
}

function Listings({ item, preferences, setPreferences, notify }) {
  const [onlyRanked, setOnlyRanked] = useState(false)
  const [inStock, setInStock] = useState(false)
  const [condition, setCondition] = useState('')
  const rows = item.listings.filter(row => (!onlyRanked || row.ranked) && (!inStock || row.stock === 'in_stock') && (!condition || row.condition === condition))
  return <>
    <div className="control-row">
      <label><input type="checkbox" checked={onlyRanked} onChange={event => setOnlyRanked(event.target.checked)} /> Verified comparable</label>
      <label><input type="checkbox" checked={inStock} onChange={event => setInStock(event.target.checked)} /> In stock</label>
      <label>Condition <select value={condition} onChange={event => setCondition(event.target.value)}><option value="">All</option>{[...new Set(item.listings.map(row => row.condition).filter(Boolean))].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Bank <select value={preferences.bank} onChange={event => setPreferences({ ...preferences, bank: event.target.value })}><option value="">Any</option>{[...new Set(item.listings.flatMap(row => row.offers.map(offer => offer.bank)).filter(Boolean))].map(bank => <option key={bank}>{bank}</option>)}</select></label>
      <label>Payment <select value={preferences.method} onChange={event => setPreferences({ ...preferences, method: event.target.value })}><option value="">Any</option><option value="credit-card">Credit card</option><option value="debit-card">Debit card</option><option value="upi">UPI</option></select></label>
    </div>
    {rows.length ? rows.map(row => <article className="listing" key={row.id}>
      <div><h3>{row.retailer}</h3><p>{row.demo ? 'Demo listing' : row.verified ? 'Verified source' : 'Unable to verify source'} · {row.identity.status}</p><small>Seller {display(row.seller)} · {row.stock === 'in_stock' ? 'In stock' : display(row.stock)} · {display(row.condition)}</small></div>
      <dl><dt>Listed price</dt><dd>{money(row.price)}</dd><dt>Shipping</dt><dd>{money(row.shipping)}</dd><dt>MRP</dt><dd>{money(row.mrp)}</dd><dt>Delivery</dt><dd>{display(row.delivery)}</dd><dt>Warranty</dt><dd>{display(row.warranty)}</dd><dt>Returns</dt><dd>{display(row.returns)}</dd><dt>Last checked</dt><dd>{row.checkedAt ? new Date(row.checkedAt).toLocaleString('en-IN') : 'Not available'}</dd></dl>
      <div><small>Payable</small><strong className="price">{money(row.pricing.payable)}</strong><small>Effective estimate {money(row.pricing.effective)}</small>{row.pricing.applied.map(offer => <small key={offer.id}>{offer.label}</small>)}
        {row.url && <a className="button button-light" href={row.url} target="_blank" rel="noopener noreferrer" onClick={() => api.post('/affiliate/click', { productId: item.id, listingId: row.id }).catch(cause => notify(message(cause)))}>Visit store <ExternalLink size={14} /></a>}</div>
    </article>) : <Empty>No listings meet these filters.</Empty>}
  </>
}

export function ProductPage() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : tabs[0]
  const user = useSession(state => state.user)
  const [preferences, setPreferences] = useState({ bank: user?.preferences?.bank ?? '', method: user?.preferences?.method ?? '' })
  const [notice, notify] = useState('')
  const [alert, showAlert] = useState(false)
  const [target, setTarget] = useState('')
  const { ids, toggle } = useCompare()
  const result = useApi('/products/' + id + '/compare?' + new URLSearchParams(preferences))
  const offers = useApi('/products/' + id + '/offers', { enabled: tab === 'Offers' })
  const alternatives = useApi('/products/' + id + '/alternatives', { enabled: tab === 'Alternatives' })
  useEffect(() => {
    const items = JSON.parse(localStorage.getItem('pricepilot-viewed') || '[]')
    localStorage.setItem('pricepilot-viewed', JSON.stringify([id, ...items.filter(item => item !== id)].slice(0, 10)))
  }, [id])
  async function action(operation, success) {
    try { await operation(); notify(success) } catch (cause) { notify(message(cause)) }
  }
  const item = result.data
  if (!item) return <div className="container page"><Status query={result} /></div>
  return <div className="container page">
    <div className="product-hero">
      <div className="detail-photo"><ProductImage product={item} /></div>
      <div><span className="eyebrow">{item.category}</span><h1>{item.title}</h1><p>{item.subtitle} · {item.identity.model}</p>
        <div className="metrics"><span><ShieldCheck size={16} /> {item.demo ? 'Lowest example price' : 'Lowest verified price'}<strong>{money(item.lowest)}</strong></span><span>Comparable stores<strong>{item.stores}</strong></span><span>Price spread<strong>{money(item.lowest !== null ? item.highest - item.lowest : null)}</strong></span></div>
        <div className="control-row">
          <Button variant="light" onClick={() => toggle(id)} aria-pressed={ids.includes(id)}>{ids.includes(id) ? 'Remove from comparison' : 'Compare products'}</Button>
          {user ? <><Button variant="light" onClick={() => action(() => api.post('/wishlist', { productId: id }), 'Saved to wishlist')}><Heart size={16} /> Save</Button><Button variant="light" onClick={() => showAlert(!alert)}><Bell size={16} /> Price alert</Button></> : <Button asChild variant="light"><Link to="/profile"><Heart size={16} /> Sign in to save</Link></Button>}
          <Button variant="light" onClick={() => action(() => navigator.clipboard.writeText(location.href), 'Product link copied')}><Share2 size={16} /> Share</Button>
        </div>
        {alert && <form className="control-row" onSubmit={event => { event.preventDefault(); action(() => api.post('/alerts', { productId: id, target: Math.round(Number(target) * 100) }), 'Price alert saved') }}><label>Target price (₹) <input type="number" min="1" max="21474836" step=".01" value={target} onChange={event => setTarget(event.target.value)} required /></label><Button>Save alert</Button></form>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
    <nav className="tabs" aria-label="Product sections">{tabs.map(value => <button key={value} onClick={() => setParams({ tab: value })} aria-current={tab === value ? 'page' : undefined}>{value}</button>)}</nav>
    {tab === 'Compare prices' && <Listings item={item} preferences={preferences} setPreferences={setPreferences} notify={notify} />}
    {tab === 'Price history' && <History id={id} />}
    {tab === 'Offers' && <><Status query={offers} />{offers.data?.length ? offers.data.map(offer => <div className="panel" key={offer.id}><h3>{offer.label}</h3><p>{money(offer.amount)} · {offer.bank ?? 'Any bank'} · {offer.method ?? 'Any method'}</p></div>) : offers.isSuccess && <Empty>No verified offers.</Empty>}</>}
    {tab === 'Specifications' && <dl className="specs panel">{Object.entries({ ...item.identity, ...item.specs }).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}
    {tab === 'AI analysis' && <Button asChild><Link to={'/assistant?product=' + id}>Ask about this product</Link></Button>}
    {tab === 'Alternatives' && <><Status query={alternatives} />{alternatives.data?.length ? <div className="cards">{alternatives.data.map(product => <ProductCard key={product.id} product={product} />)}</div> : alternatives.isSuccess && <Empty>No alternatives in this category yet.</Empty>}</>}
  </div>
}
