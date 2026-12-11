import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { SearchBox } from '../components/SearchBox'
import { Empty, ProductCard, ProductImage } from '../components/ui'
import { api, apiBaseUrl, message } from '../services/api'

export function SearchPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const term = params.get('q') ?? ''
  const linked = /^(?:https?:\/\/|www\.|[\w.-]+\.[a-z]{2,}\/)/i.test(term)
  const [state, setState] = useState(null)
  const [fault, setFault] = useState('')
  useEffect(() => {
    let source
    let active = true
    setState(null)
    setFault('')
    if (term) api.post('/search', { query: term }).then(({ data }) => {
      if (!active) return
      setState(data)
      source = new EventSource(apiBaseUrl + '/search/' + data.id + '/events')
      source.onmessage = event => {
        const next = JSON.parse(event.data)
        setState(next)
        if (next.complete) {
          source.close()
          const exact = next.results.find(item => item.observed && item.observationCount)
          if (linked && exact && next.results[0]?.id === exact.id) navigate('/shopping/' + next.id + '/' + exact.id)
        }
      }
      source.onerror = () => {
        source.close()
        api.get('/search/' + data.id).then(({ data: latest }) => {
          if (!active) return
          setState(latest)
          if (!latest.complete) setFault('Search updates were interrupted. Retry the search to reconnect.')
        }).catch(cause => { if (active) setFault(message(cause)) })
      }
    }).catch(cause => { if (active) setFault(message(cause)) })
    return () => { active = false; source?.close() }
  }, [term, linked, navigate])
  return <div className="container page">
    <SearchBox initial={term} key={term} />
    <h1>{term ? 'Search results' : 'Find a product'}</h1>
    {term && !linked && <p className="muted">Results for {term}. Select the exact variant to view comparable prices.</p>}
    {term && !state?.complete && !fault && <p role="status">{state?.stage || 'Requesting search'}…</p>}
    {fault && <p role="alert">{fault}</p>}
    {state?.unavailable.length > 0 && <p className="notice">Could not check {state.unavailable.join(', ')}.</p>}
    {state?.resolvedProduct && !state.results.length && <p className="notice">Link resolved to {state.resolvedProduct.retailer} product {state.resolvedProduct.id}. You can also enter the product name above.</p>}
    {state?.identifiedProduct && !state.results.length && <section className="panel product-hero">
      <div className="detail-photo"><ProductImage product={state.identifiedProduct} /></div>
      <div><h2>{state.identifiedProduct.title}</h2>
        <p>{state.resolvedProduct?.retailer}{state.resolvedProduct?.country ? ' · ' + state.resolvedProduct.country : ''}{state.resolvedProduct?.currency ? ' · ' + state.resolvedProduct.currency : ''}</p>
        <dl className="specs">{Object.entries(state.identifiedProduct.specs ?? {}).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>
    </section>}
    {state?.warnings?.map(warning => <p className="notice" key={warning}>{warning}</p>)}
    {state?.results.length > 0 && <div className="cards">{state.results.map(product => <ProductCard product={product} key={product.id} />)}</div>}
    {state?.complete && !state.results.length && <Empty>{state.errorCodes?.includes('PROVIDER_NOT_CONFIGURED') || state.unavailable.length ? 'Price comparison is unavailable right now. You can enter the product name and variant above.' : 'No comparable listings found. Enter the brand, model and variant, or paste the full retailer product link.'}</Empty>}
  </div>
}
