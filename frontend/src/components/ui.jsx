import { Slot } from '@radix-ui/react-slot'
import { Package, Plus, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { money, useCompare } from '../services/api'

export function Button({ asChild, variant = 'primary', className = '', ...props }) {
  const Tag = asChild ? Slot : 'button'
  return <Tag className={`button button-${variant} ${className}`} {...props} />
}

export function ProductImage({ product }) {
  return product.image ? <img src={product.image} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true }} /> : <Package size={42} strokeWidth={1} />
}

export function ProductCard({ product }) {
  const selected = useCompare(state => state.ids.includes(product.id))
  const toggle = useCompare(state => state.toggle)
  const destination = product.observed ? '/shopping/' + product.searchId + '/' + product.id : '/product/' + product.id
  const prices = product.demo ? product.listings.map(item => item.price) : []
  return <article className="product-card">
    {product.discovery ? <div className="product-photo"><ProductImage product={product} /></div> : <Link className="product-photo" to={destination} aria-label={product.title}><ProductImage product={product} /></Link>}
    <div className="product-copy">
      <span className="eyebrow">{product.category}</span>
      <h3>{product.discovery ? product.title : <Link to={destination}>{product.title}</Link>}</h3>
      <p>{product.subtitle || product.source}</p>
      <div className="card-bottom">
        <div>{prices.length ? <><strong>{money(Math.min(...prices))}</strong><small>Example price</small></> : <small>{product.observed ? (product.observationCount ? product.observationCount + ' retailer observations' : 'Check variant and availability') : 'See comparable prices'}</small>}</div>
        {!product.discovery && !product.observed && <Button variant="light" aria-label={selected ? 'Remove from comparison' : 'Add to comparison'} aria-pressed={selected} onClick={() => toggle(product.id)}>{selected ? <Check size={17} /> : <Plus size={17} />}</Button>}
      </div>
    </div>
  </article>
}

export function Empty({ children }) { return <div className="empty">{children}</div> }
export function Status({ query }) {
  if (query.isPending) return <p role="status">Loading…</p>
  if (query.isError) return <p role="alert">{query.error.response?.data?.error ?? query.error.message}</p>
  return null
}
