import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { BellRing, ChevronRight, Headphones, Laptop, ShieldCheck, Smartphone, Watch, Scale, Zap } from 'lucide-react'
import { PriceDrops } from '../components/PriceDrops'
import { SearchBox } from '../components/SearchBox'
import { Empty, ProductCard, Status } from '../components/ui'
import { useApi } from '../services/api'

const categories = [['Smartphones', Smartphone, 'mint'], ['Laptops', Laptop, 'blue'], ['Audio', Headphones, 'sand'], ['Wearables', Watch, 'lilac']]
const trending = ['iPhone 16', 'Sony WH-1000XM5', 'MacBook Air', 'Samsung Galaxy Watch']

export function Discover() {
  const catalog = useApi('/catalog')
  const offers = useApi('/deals')
  const viewed = JSON.parse(localStorage.getItem('pricepilot-viewed') || '[]')
  const recentlyViewed = (catalog.data ?? []).filter(product => viewed.includes(product.id))
  return <>
    <div className="hero">
      <motion.div className="hero-content" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }}>
        <h1>Same product.<br /><em>Better price.</em></h1>
        <p>Compare trusted stores, discover real offers and shop without overpaying.</p>
        <SearchBox />
        <div className="trending"><span>Popular searches</span>{trending.map(item => <Link key={item} to={'/search?q=' + encodeURIComponent(item)}>{item}</Link>)}</div>
      </motion.div>
    </div>
    <section className="benefits" aria-label="Shopping tools">
      <div><Scale /><span><strong>Compare total prices</strong><small>See what you’ll actually pay</small></span></div>
      <div><ShieldCheck /><span><strong>Match the exact variant</strong><small>Check storage, colour and condition</small></span></div>
      <div><BellRing /><span><strong>Track a target price</strong><small>Get notified when it’s reached</small></span></div>
    </section>
    <section className="container section">
      <div className="section-head"><div><span className="eyebrow">EXPLORE</span><h2>Shop by category</h2></div></div>
      <div className="categories">{categories.map(([name, Icon, tone]) => <Link className="category" to={'/search?q=' + name} key={name}><span className={'category-icon ' + tone}><Icon size={23} /></span><strong>{name}</strong><ChevronRight size={16} /></Link>)}</div>
    </section>
    <section className="container section">
      <div className="section-head"><div><span className="eyebrow"><Zap size={14} /> PRICE CHECK</span><h2>Popular comparisons</h2></div><Link to="/compare">Open comparison</Link></div>
      <Status query={catalog} />
      {catalog.data?.length > 0 ? <div className="cards">{catalog.data.slice(0, 8).map(item => <ProductCard key={item.id} product={item} />)}</div> : catalog.isSuccess && <Empty>Search for a product to discover available results.</Empty>}
    </section>
    <div className="container"><PriceDrops /></div>
    {offers.data?.items.length > 0 && <section className="container section"><div className="section-head"><h2>Available offers</h2><Link to="/deals">Browse deals</Link></div><div className="categories">{offers.data.items.slice(0, 4).map(item => <Link className="category" to={'/product/' + item.productId + '?tab=Offers'} key={item.id + item.productId}><div><strong>{item.title}</strong><small>{item.label}</small></div></Link>)}</div></section>}
    {recentlyViewed.length > 0 && <section className="container section"><h2>Recently viewed</h2><div className="cards">{recentlyViewed.map(item => <ProductCard key={item.id} product={item} />)}</div></section>}
  </>
}
