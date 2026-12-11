import { Link, useParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { Empty, ProductImage, Status } from '../components/ui'
import { money, useApi } from '../services/api'

function RetailerRow({ row, lowest, uncertain = false }) {
  return <article className="listing">
    <div>{row.logo && <img src={row.logo} alt="" width="28" height="28" referrerPolicy="no-referrer" />}<h3>{row.retailer}</h3><p>{row.title}</p><small>{row.seller || 'Seller unavailable'}</small><small>{uncertain ? (row.identity.status === 'compatible alternative' ? 'Compatible alternative · ' : '') + row.identity.reasons.join(', ') : 'Observed on Google Shopping'}</small></div>
    <dl><dt>Original price</dt><dd>{money(row.mrp)}</dd><dt>Delivery charge</dt><dd>{money(row.shipping)}</dd><dt>Observed total</dt><dd>{money(row.total)}</dd><dt>Availability</dt><dd>{row.stock || 'Unknown'}</dd><dt>Observed at</dt><dd>{new Date(row.checkedAt).toLocaleString('en-IN')}</dd></dl>
    <div><small>{lowest ? 'Lowest observed item price' : 'Observed item price'}</small><strong className="price">{money(row.price)}</strong>
      {row.offers.length ? row.offers.map((offer, index) => <small key={index}>{offer.label}{offer.code && ' · ' + offer.code}</small>) : <small>Offer information unavailable</small>}
      <a className="button button-light" href={row.url} target="_blank" rel="noopener noreferrer">Visit Store <ExternalLink size={14} /></a>
    </div>
  </article>
}

export function ObservedPage() {
  const { searchId, productId } = useParams()
  const result = useApi('/search/' + searchId + '/comparison/' + productId)
  const data = result.data
  if (!data) return <div className="container page"><Status query={result} /><Link className="button button-light" to="/search">Start a new search</Link></div>
  const { product, comparison, listings, possibleMatches, warnings } = data
  return <div className="container page">
    <div className="product-hero"><div className="detail-photo"><ProductImage product={product} /></div><div>
      <span className="eyebrow">Shopping comparison</span><h1>{product.title}</h1><p>{product.brand} {product.model}</p>
      <div className="metrics"><span>Lowest observed item price<strong>{money(comparison.lowestPrice)}</strong></span><span>Highest observed item price<strong>{money(comparison.highestPrice)}</strong></span><span>Comparable stores<strong>{comparison.totalStores}</strong></span><span>Observed price spread<strong>{money(comparison.potentialSavings)}</strong></span></div>
      <p>Prices are Google Shopping observations. Delivery, checkout prices, and availability can change.</p>
    </div></div>
    {warnings.map(warning => <p key={warning} className="notice">{warning}</p>)}
    {Object.keys(product.specs ?? {}).length > 0 && <dl className="specs panel">{Object.entries(product.specs).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    <h2>Retailer prices</h2>
    {listings.length ? listings.map(row => <RetailerRow row={row} key={row.id} lowest={comparison.lowestPrice !== null && row.price === comparison.lowestPrice} />)
      : <Empty>No comparable retailer listings were found. Try a <Link to="/search">more specific product search</Link>.</Empty>}
    {possibleMatches.length > 0 && <><h2>Confirm these variants at the store</h2>{possibleMatches.map(row => <RetailerRow key={row.id} row={row} uncertain />)}</>}
  </div>
}
