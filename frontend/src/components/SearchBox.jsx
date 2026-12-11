import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Clipboard, Search } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useApi } from '../services/api'
import { Button } from './ui'

export function SearchBox({ initial = '' }) {
  const navigate = useNavigate()
  const { register, handleSubmit, watch, setValue } = useForm({ defaultValues: { query: initial } })
  const term = watch('query').trim()
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState('')
  const suggestions = useApi('/search/suggestions?q=' + encodeURIComponent(term), { enabled: focused && term.length >= 2 && !term.includes('/') })
  const recent = JSON.parse(localStorage.getItem('pricepilot-recent') || '[]')
  function search(value) {
    const result = z.string().trim().min(1).max(350).safeParse(value)
    if (!result.success) { setError('Enter a product name or link.'); return }
    const next = [result.data, ...recent.filter(item => item !== result.data)].slice(0, 6)
    localStorage.setItem('pricepilot-recent', JSON.stringify(next))
    setFocused(false)
    setError('')
    navigate('/search?q=' + encodeURIComponent(result.data))
  }
  async function paste() {
    try { setValue('query', await navigator.clipboard.readText()); setFocused(true); setError('') }
    catch { setError('Paste your product link into the search field.') }
  }
  return <div className="search-wrap" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
    <form className="search-box" onSubmit={handleSubmit(values => search(values.query))}>
      <Search size={23} />
      <input aria-label="Product name or store link" placeholder="Search for a product or paste a store link" maxLength={350} {...register('query')} onFocus={() => setFocused(true)} onKeyDown={event => { if (event.key === 'Escape') setFocused(false) }} />
      <Button type="button" variant="plain" aria-label="Paste product link" onClick={paste}><Clipboard size={17} /><span>Paste link</span></Button>
      <Button type="submit">Compare</Button>
    </form>
    {error && <div role="alert" className="search-error">{error}</div>}
    {focused && (suggestions.data?.length > 0 || (!term && recent.length > 0)) && <div className="suggestions">
      {term ? suggestions.data.map(item => <Link key={item.id} to={'/product/' + item.id} onClick={() => setFocused(false)}>{item.image && <img src={item.image} alt="" />}<span>{item.title}<small>{item.subtitle}</small></span></Link>)
        : recent.map(item => <button key={item} onClick={() => search(item)}>{item}</button>)}
    </div>}
  </div>
}
