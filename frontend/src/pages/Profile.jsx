import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Empty, Status } from '../components/ui'
import { api, message, money, useApi, useSession } from '../services/api'

function GoogleSignIn({ clientId, onSession, onError }) {
  useEffect(() => {
    if (!clientId) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      const target = document.getElementById('google-sign-in')
      if (!target) return
      window.google.accounts.id.initialize({ client_id: clientId, callback: ({ credential }) => api.post('/auth/google', { credential }).then(({ data }) => onSession(data)).catch(cause => onError(message(cause))) })
      window.google.accounts.id.renderButton(target, { theme: 'outline', size: 'large' })
    }
    document.head.append(script)
    return () => script.remove()
  }, [clientId, onSession, onError])
  return clientId ? <div id="google-sign-in" /> : null
}

export function ProfilePage({ section = 'Profile' }) {
  const { user, setSession } = useSession()
  const health = useApi('/health')
  const cache = useQueryClient()
  const location = useLocation()
  const resetToken = location.hash.startsWith('#reset=') ? location.hash.slice(7) : ''
  const [mode, setMode] = useState('login')
  const [notice, setNotice] = useState('')
  const [deleting, setDeleting] = useState(false)
  const active = resetToken && mode !== 'reset-complete' ? 'reset-password' : mode === 'reset-complete' ? 'login' : mode
  const resource = { Watchlist: '/alerts', Wishlist: '/wishlist', Notifications: '/notifications' }[section]
  const result = useApi(resource || '/search-history', { enabled: Boolean(user) })
  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.target))
    try {
      const { data } = await api.post('/auth/' + active, active === 'reset-password' ? { ...fields, token: resetToken } : fields)
      if (data?.accessToken) { setSession(data); setNotice('') }
      else if (active === 'reset-password') { setMode('reset-complete'); setNotice('Password updated. Sign in again.') }
      else setNotice('If an eligible account exists, password reset instructions will be sent.')
    } catch (cause) { setNotice(message(cause)) }
  }
  async function mutate(operation, text = '') {
    try { await operation(); setNotice(text); await cache.invalidateQueries() }
    catch (cause) { setNotice(message(cause)) }
  }
  return <div className="container page"><h1>{section}</h1>
    {notice && <p className="notice" role="status">{notice}</p>}
    {!user ? health.data?.accounts ? <form className="panel auth-form stack" onSubmit={submit}>
      <h2>{{ login: 'Sign in', register: 'Create an account', 'forgot-password': 'Reset your password', 'reset-password': 'Choose a new password' }[active]}</h2>
      {active !== 'reset-password' && <label>Email<input autoComplete="email" name="email" type="email" required /></label>}
      {active !== 'forgot-password' && <label>Password<input autoComplete={active === 'login' ? 'current-password' : 'new-password'} type="password" name="password" minLength={12} maxLength={128} required /></label>}
      <Button>Continue</Button>
      {active === 'login' && <GoogleSignIn clientId={health.data.googleClientId} onSession={setSession} onError={setNotice} />}
      {active !== 'reset-password' && <div className="control-row">{[['login', 'Sign in'], ['register', 'Create account'], ['forgot-password', 'Forgot password']].filter(([key]) => key !== active).map(([key, title]) => <Button key={key} type="button" variant="light" onClick={() => { setMode(key); setNotice('') }}>{title}</Button>)}</div>}
    </form> : <><Status query={health} />{health.isSuccess && <Empty>{health.data.demo ? 'Accounts, persistent watchlists and notifications are unavailable in the local demo.' : 'Accounts are unavailable on this server.'}</Empty>}</> : <>
      <div className="control-row"><Button asChild variant="light"><Link to="/wishlist">Wishlist</Link></Button><Button asChild variant="light"><Link to="/watchlist">Watchlist</Link></Button><Button asChild variant="light"><Link to="/notifications">Notifications</Link></Button>{user.role === 'admin' && <Button asChild variant="light"><Link to="/admin">Admin</Link></Button>}</div>
      {section === 'Profile' && <div className="panel"><h2>{user.email}</h2><form className="control-row" onSubmit={event => {
        event.preventDefault()
        const fields = new FormData(event.target)
        mutate(async () => { const { data } = await api.patch('/auth/profile', { bank: fields.get('bank'), method: fields.get('method'), inApp: fields.has('inApp') }); setSession({ accessToken: useSession.getState().token, user: data }) }, 'Preferences saved')
      }}><label>Preferred bank <input name="bank" defaultValue={user.preferences.bank} /></label><label>Payment <select name="method" defaultValue={user.preferences.method ?? ''}><option value="">Any</option><option value="credit-card">Credit card</option><option value="debit-card">Debit card</option><option value="upi">UPI</option></select></label><label><input name="inApp" type="checkbox" defaultChecked={user.preferences.inApp !== false} /> In-app alerts</label><Button>Save preferences</Button></form>
      <div className="control-row"><Button variant="light" onClick={() => mutate(async () => { await api.post('/auth/logout'); setSession(null) })}>Sign out</Button><Button variant="light" onClick={() => setDeleting(!deleting)}>Delete account</Button>
      {deleting && <Button onClick={() => mutate(async () => { await api.delete('/auth/profile'); setSession(null); setDeleting(false) }, 'Account deleted')}>Confirm account deletion</Button>}</div></div>}
      <Status query={result} />
      {result.data?.length ? result.data.map(entry => <div className="panel control-row" key={entry.id ?? entry.variantId}>
        {entry.variant ? <Link to={'/product/' + entry.variantId}>{entry.variant.product.title}</Link> : <span>{entry.message ?? entry.query}</span>}
        {entry.target && <><span>Target {money(entry.target)}</span><Button variant="light" onClick={() => mutate(() => api.patch('/alerts/' + entry.id, { enabled: !entry.enabled }))}>{entry.enabled ? 'Pause' : 'Enable'}</Button></>}
        {entry.variant && <Button variant="light" onClick={() => mutate(() => api.delete(resource + '/' + (entry.id ?? entry.variantId)))}>Remove</Button>}
        {entry.message && !entry.readAt && <Button variant="light" onClick={() => mutate(() => api.patch('/notifications/' + entry.id + '/read'))}>Mark read</Button>}
      </div>) : result.isSuccess && <Empty>{section === 'Profile' ? 'No search history.' : 'Nothing here yet.'}</Empty>}
    </>}
  </div>
}

export function AdminPage() {
  const cache = useQueryClient()
  const [notice, setNotice] = useState('')
  const analytics = useApi('/admin/analytics')
  const providers = useApi('/admin/providers')
  const jobs = useApi('/admin/jobs')
  const matches = useApi('/admin/product-matches')
  return <div className="container page"><h1>Admin</h1>{notice && <p role="alert">{notice}</p>}<Status query={analytics} />
    {analytics.data && <><div className="metrics">{Object.entries(analytics.data).map(([key, value]) => <span key={key}>{key}<strong>{value}</strong></span>)}</div><h2>Retailers</h2><Status query={providers} />
    {providers.data?.map(item => <div className="panel control-row" key={item.id}>{item.name}<Button onClick={async () => {
      try { await api.patch('/admin/providers/' + item.id, { enabled: !item.enabled }); cache.invalidateQueries({ queryKey: ['/admin/providers'] }) }
      catch (cause) { setNotice(message(cause)) }
    }}>{item.enabled ? 'Disable' : 'Enable'}</Button></div>)}
    <h2>Background jobs</h2><Status query={jobs} />{jobs.data?.length ? jobs.data.map(item => <p key={item.id}>{item.id} · {item.status}</p>) : jobs.isSuccess && <Empty>No worker runs recorded.</Empty>}
    <h2>Match review</h2><Status query={matches} />{matches.data?.length ? matches.data.map(item => <p key={item.id}>{item.listingId} · {item.status} · {item.confidence}</p>) : matches.isSuccess && <Empty>No matches queued for review.</Empty>}</>}
  </div>
}
