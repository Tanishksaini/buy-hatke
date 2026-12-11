import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Bell, Compass, Flame, Heart, Radar, Search, Sparkles, UserRound, Bookmark, Scale } from 'lucide-react'
import { Discover } from './pages/Discover'
import { QuickCommerceCompare } from './pages/QuickCommerceCompare'
import { SearchPage } from './pages/Search'
import { ObservedPage } from './pages/Observed'
import { ProductPage } from './pages/Product'
import { AdminPage, ProfilePage } from './pages/Profile'
import { AssistantPage, ComparePage, DealsPage } from './pages/Tools'
import { restoreSession, useApi, useCompare } from './services/api'
import './styles.css'

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15000, refetchOnWindowFocus: false } } })
const mobile = [['/', 'Home', Compass], ['/search', 'Search', Search], ['/deals', 'Deals', Flame], ['/watchlist', 'Watchlist', Bookmark], ['/profile', 'Profile', UserRound]]
function App() {
  const health = useApi('/health')
  if (health.isPending) return <main className="container page" role="status">Loading PricePilot…</main>
  if (health.isError || health.data?.status !== 'ok') return <main className="container page">
    <h1>PricePilot</h1>
    <p className="notice" role="alert">Could not connect to the PricePilot API. Try again shortly.</p>
    <button className="button button-primary" disabled={health.isFetching} onClick={() => health.refetch()}>Retry connection</button>
  </main>
  if (health.data?.quickCommerce) return <QuickCommerceCompare config={health.data.quickCommerce} />
  return <CatalogApp health={health} />
}

function CatalogApp({ health }) {
  const count = useCompare(state => state.ids.length)
  const location = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])
  useEffect(() => { if (health.data?.accounts) restoreSession().catch(() => {}) }, [health.data?.accounts])
  return <>
    <header className="site-header"><div className="container header">
      <Link className="brand" to="/"><span><Radar size={23} /></span>Price<span className="brand-green">Pilot</span></Link>
      <nav className="desktop-nav" aria-label="Primary navigation"><NavLink to="/" end>Discover</NavLink><NavLink to="/compare">Price Compare{count > 0 && <sup>{count}</sup>}</NavLink><NavLink to="/deals">Deals</NavLink><NavLink to="/watchlist">Price Tracker</NavLink></nav>
      <div className="header-actions"><NavLink to="/assistant" className="assistant-link"><Sparkles size={17} /><span>AI Assistant</span></NavLink><NavLink to="/search" aria-label="Search"><Search size={20} /></NavLink><NavLink to="/wishlist" aria-label="Wishlist"><Heart size={20} /></NavLink><NavLink to="/notifications" aria-label="Notifications"><Bell size={20} /></NavLink><NavLink to="/profile" aria-label="Profile"><UserRound size={20} /></NavLink></div>
    </div></header>
    {health.data?.demo && <div className="demo-banner">Demo mode · Sample products, photos and prices for exploration</div>}
    {health.data && !health.data.demo && !health.data.providers?.length && <div className="demo-banner">Live data providers are currently unavailable</div>}
    <main><Routes><Route path="/" element={<Discover />} /><Route path="/search" element={<SearchPage />} /><Route path="/shopping/:searchId/:productId" element={<ObservedPage />} /><Route path="/product/:id" element={<ProductPage />} /><Route path="/compare" element={<ComparePage />} /><Route path="/deals" element={<DealsPage />} /><Route path="/assistant" element={<AssistantPage />} /><Route path="/profile" element={<ProfilePage key="profile" />} /><Route path="/wishlist" element={<ProfilePage key="wishlist" section="Wishlist" />} /><Route path="/watchlist" element={<ProfilePage key="watchlist" section="Watchlist" />} /><Route path="/notifications" element={<ProfilePage key="notifications" section="Notifications" />} /><Route path="/admin" element={<AdminPage />} /><Route path="*" element={<div className="container page"><h1>Page unavailable</h1><Link to="/">Go to Discover</Link></div>} /></Routes></main>
    {count > 0 && location.pathname !== '/compare' && <Link className="compare-float button button-primary" to="/compare"><Scale size={18} /> Compare ({count}/4)</Link>}
    <footer><div className="container"><strong>PricePilot</strong><span>Store links may earn a commission. Rankings use comparable payable prices.</span></div></footer>
    <nav className="mobile-nav" aria-label="Mobile navigation">{mobile.map(([path, title, Icon]) => <NavLink key={path} to={path} end={path === '/'}><Icon size={20} />{title}</NavLink>)}</nav>
  </>
}

createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><BrowserRouter><App /></BrowserRouter></QueryClientProvider>)
