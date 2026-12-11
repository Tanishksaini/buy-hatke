import React, { useState } from 'react'
import { ArrowRight, ExternalLink, MapPin, Radar, Search, SlidersHorizontal } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { api, message, money } from '../services/api'
import { quickCommerceCandidates, sameQuickCommerceVariant, topQuickCommerceRetailers } from '../services/quick-commerce-match'

function RetailerLogo({ retailer, source, hasSearchLogo }) {
  const fallback = hasSearchLogo ? `https://d2chhaxkq6tvay.cloudfront.net/platforms/${retailer.toLowerCase()}.webp` : null
  const [logo, setLogo] = useState(source || fallback)
  return <span className="retailer-logo" aria-hidden="true">
    {logo ? <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setLogo(logo === fallback ? null : fallback)} />
      : retailer.slice(0, 2).toUpperCase()}
  </span>
}

function stock(item) {
  if (item.available === true) return 'In stock'
  if (item.available === false) return 'Out of stock'
  return 'Stock unconfirmed'
}

function Offer({ offer, location, canRefresh, hasSearchLogo, bestPrice }) {
  const details = useMutation({
    mutationFn: async () => (await api.post('/quick-commerce/item', {
      retailer: offer.retailer, id: offer.id, location
    }, { timeout: 30000 })).data
  })
  const matchingDetails = details.data?.items.filter(item => sameQuickCommerceVariant(offer, item))

  return <article className="quick-offer">
    <div className="quick-store">
      <RetailerLogo retailer={offer.retailer} source={offer.retailerLogo} hasSearchLogo={hasSearchLogo} />
      <h3>{offer.retailer}</h3>
      {bestPrice && <span className="quick-best">Lowest in stock</span>}
    </div>
    <div className="quick-offer-price">
      <strong className="price">{money(offer.price)}</strong>
      {offer.mrp > offer.price && offer.price != null && <small>MRP <s>{money(offer.mrp)}</s></small>}
    </div>
    <p className="quick-stock" data-available={offer.available}>{stock(offer)}{offer.delivery && offer.available === true ? ` · ${offer.delivery}` : ''}</p>
    <p className="quick-listing-name">{offer.name}{offer.quantity ? ` · ${offer.quantity}` : ''}</p>
    <div className="quick-offer-actions">
      {offer.source && <a className="button button-primary" href={offer.source} target="_blank" rel="noreferrer">Visit retailer <ExternalLink size={15} /></a>}
      {canRefresh && !details.isSuccess && <button className="button button-plain" disabled={details.isPending} onClick={() => details.mutate()}>
        {details.isPending ? 'Loading details…' : 'Item details · 1 credit'}
      </button>}
    </div>
    {details.isError && <p className="search-error quick-details" role="alert">{message(details.error)}</p>}
    {details.isSuccess && !matchingDetails.length && <p className="quick-details">No details for this variant at this location.</p>}
    {(matchingDetails ?? (offer.specifications ? [offer] : [])).map(item => <div className="quick-details specs" key={item.id}>
      {canRefresh && <p><strong>{item.name}</strong> · {money(item.price)} · {stock(item)}{item.quantity ? ` · ${item.quantity}` : ''}</p>}
      {item.specifications.map((spec, index) => <div key={index}><span>{spec.label}</span><span>{spec.value}</span></div>)}
    </div>)}
  </article>
}

export function QuickCommerceCompare({ config }) {
  const [query, setQuery] = useState('')
  const [location, setLocation] = useState(config.locations[0].id)
  const [platforms, setPlatforms] = useState(config.defaultPlatforms)
  const [selected, setSelected] = useState(null)
  const [showAllCandidates, setShowAllCandidates] = useState(false)
  const comparison = useMutation({
    mutationFn: async input => (await api.post('/quick-commerce/search', input, { timeout: 30000 })).data
  })
  const exactInput = /^https?:\/\//i.test(query.trim())
  const canSearch = query.trim() && (exactInput || platforms.length > 0) && !comparison.isPending
  const resultLocation = config.locations.find(item => item.id === comparison.variables?.location)
  const offers = comparison.data?.groups.flatMap(group => group.offers) ?? []
  const candidates = comparison.isSuccess && !comparison.data.exactLink
    ? quickCommerceCandidates(comparison.variables.query, offers) : []
  const anchor = selected ?? (candidates.length === 1 ? candidates[0] : null)
  const matches = comparison.data?.exactLink ? offers : anchor ? offers.filter(offer => sameQuickCommerceVariant(anchor, offer)) : []
  const ranked = comparison.data?.exactLink ? matches : topQuickCommerceRetailers(matches)
  const product = anchor ?? (comparison.data?.exactLink ? matches[0] : null)
  const failedRetailers = comparison.data?.groups.filter(group => group.failed).map(group => group.retailer) ?? []

  return <div className="quick-page">
    <header className="site-header"><div className="container header">
      <a className="brand" href="/"><span><Radar size={23} /></span>Price<span className="brand-green">Pilot</span></a>
      <span className="quick-market"><MapPin size={16} /> India</span>
    </div></header>
    <main>
      <section className="hero quick-hero">
        <div className="hero-content">
          <h1>Compare prices for<br /><em>the exact product.</em></h1>
          <p>Find the same model, size or pack across Indian retailers.</p>
          <form className="search-wrap" onSubmit={event => {
            event.preventDefault()
            if (canSearch) {
              setSelected(null)
              setShowAllCandidates(false)
              comparison.mutate({ query: query.trim(), location, platforms: exactInput ? undefined : platforms, page: 1 })
            }
          }}>
            <div className="search-box">
              <Search size={20} aria-hidden="true" />
              <input aria-label="Product name or link" placeholder="e.g. iPhone 16 128 GB or Amul milk 500 ml" maxLength={350} value={query} onChange={event => setQuery(event.target.value)} required />
              <button className="button button-primary" disabled={!canSearch}>Compare <ArrowRight size={17} /></button>
            </div>
            <div className="control-row">
              <label>Delivery location
                <select value={location} onChange={event => setLocation(event.target.value)}>
                  {config.locations.map(item => <option key={item.id} value={item.id}>{item.label} · {item.pincode}</option>)}
                </select>
              </label>
              <span>{exactInput ? 'Product link · 1 credit' : `Up to ${platforms.length} credits per search`}</span>
            </div>
            {!exactInput && <details className="quick-retailers">
              <summary><SlidersHorizontal size={15} /> Retailers · {platforms.length} selected</summary>
              <div className="control-row">
                <span>Choose up to {config.maxSearchPlatforms} retailers.</span>
                <button type="button" className="button button-light" onClick={() => setPlatforms(config.defaultPlatforms)}>Reset to default</button>
                <button type="button" className="button button-light" onClick={() => setPlatforms([])}>Clear</button>
              </div>
              <div className="quick-platforms">
                {config.platforms.map(retailer => <label key={retailer}>
                  <input type="checkbox" checked={platforms.includes(retailer)}
                    disabled={platforms.length >= config.maxSearchPlatforms && !platforms.includes(retailer)}
                    onChange={event => setPlatforms(current => event.target.checked
                      ? [...current, retailer].slice(0, config.maxSearchPlatforms) : current.filter(item => item !== retailer))} /> {retailer}
                </label>)}
              </div>
            </details>}
          </form>
        </div>
      </section>
      <section className="container page quick-results" aria-live="polite">
        {comparison.isPending && <p role="status">Checking retailers…</p>}
        {comparison.isError && <p className="search-error" role="alert">{message(comparison.error)}</p>}
        {comparison.isSuccess && <>
          <div className="quick-product">
            {product?.image && <img src={product.image} alt="" referrerPolicy="no-referrer" />}
            <div>
              <h2>{product?.name ?? (comparison.data.exactLink ? 'Product details' : 'Choose the exact product')}</h2>
              {product?.quantity && <p className="quick-variant">{product.quantity}</p>}
              <p className="quick-location"><MapPin size={16} /> {resultLocation.label} · {resultLocation.pincode}</p>
            </div>
            {anchor && candidates.length > 1 && <button className="button button-light" onClick={() => setSelected(null)}>Change variant</button>}
          </div>
          {!anchor && candidates.length > 1 && <div className="quick-candidates">
            {(showAllCandidates ? candidates : candidates.slice(0, 12)).map(offer => <button className="button button-light" key={JSON.stringify([offer.retailer, offer.id])} onClick={() => setSelected(offer)}>
              {offer.image && <img src={offer.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
              <span>{offer.name}<small>{[offer.quantity, offer.retailer].filter(Boolean).join(' · ')}</small></span>
            </button>)}
            {!showAllCandidates && candidates.length > 12 && <button className="button button-light" onClick={() => setShowAllCandidates(true)}>Show more variants</button>}
          </div>}
          {!ranked.length && (anchor || comparison.data.exactLink || !candidates.length) && <p className="empty">No matching listings on this page. Try the exact model, size or pack size.</p>}
          {ranked.length > 0 && <>
            <h3 className="quick-offers-title">{comparison.data.exactLink ? 'Retailer listing' : `Top ${ranked.length} matching ${ranked.length === 1 ? 'retailer' : 'retailers'}`}</h3>
            <div className="quick-offers">
              {ranked.map((offer, index) => <Offer key={JSON.stringify([offer.retailer, offer.id])} offer={offer} location={resultLocation.id}
                canRefresh={!comparison.data.exactLink} hasSearchLogo={config.platforms.includes(offer.retailer)}
                bestPrice={!comparison.data.exactLink && ranked.length > 1 && index === 0 && offer.available === true && offer.price != null} />)}
            </div>
          </>}
          {failedRetailers.length > 0 && <p className="muted">Could not check {failedRetailers.join(', ')}.</p>}
          {comparison.data.nextPage && <button className="button button-light" onClick={() => {
            setShowAllCandidates(false)
            comparison.mutate({ ...comparison.variables, page: comparison.data.nextPage })
          }}>Next page · up to {comparison.variables.platforms.length} credits</button>}
        </>}
      </section>
    </main>
  </div>
}
