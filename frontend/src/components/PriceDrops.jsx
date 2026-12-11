import { Link } from 'react-router-dom'
import { money, useApi } from '../services/api'
import { ProductImage, Status } from './ui'

export function PriceDrops() {
  const result = useApi('/deals/price-drops')
  if (result.isError) return <Status query={result} />
  if (!result.data?.length) return null
  return <section className="section">
    <div className="section-head"><h2>Verified price drops</h2></div>
    <div className="cards">{result.data.map(item => <Link className="product-card" to={'/product/' + item.productId} key={item.id}>
      <div className="product-photo"><ProductImage product={item} /></div>
      <div className="product-copy"><span className="eyebrow">{money(item.drop)} lower</span><h3>{item.title}</h3><p>{item.retailer}</p><strong>{money(item.payable)}</strong></div>
    </Link>)}</div>
  </section>
}
