import axios from 'axios'
import { useQuery } from '@tanstack/react-query'
import { create } from 'zustand'

export const useSession = create(set => ({ user: null, token: null, setSession: session => set({ user: session?.user ?? null, token: session?.accessToken ?? null }) }))
export const useCompare = create(set => ({ ids: [], toggle: id => set(state => ({ ids: state.ids.includes(id) ? state.ids.filter(value => value !== id) : [...state.ids, id].slice(0, 4) })) }))
const configuredApi = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
// Accept either a backend origin or a complete API base URL.
export const apiBaseUrl = /^https?:\/\/[^/]+$/i.test(configuredApi ?? '')
  ? configuredApi + '/api'
  : configuredApi || '/api'
export const api = axios.create({ baseURL: apiBaseUrl, timeout: 15000, withCredentials: true })
api.interceptors.request.use(config => {
  const token = useSession.getState().token
  if (token) config.headers.Authorization = 'Bearer ' + token
  return config
})
let refresh
export function restoreSession() {
  refresh ??= api.post('/auth/refresh').then(({ data }) => {
    useSession.getState().setSession(data)
    return data.accessToken
  }).finally(() => { refresh = null })
  return refresh
}
api.interceptors.response.use(response => response, async cause => {
  const config = cause.config
  if (cause.response?.status === 401 && config && !config.url.startsWith('/auth/') && !config.retried && useSession.getState().token) {
    config.retried = true
    await restoreSession()
    return api(config)
  }
  throw cause
})
export const useApi = (path, options = {}) => {
  const userId = useSession(state => state.user?.id)
  return useQuery({ queryKey: [path, userId], queryFn: async () => (await api.get(path)).data, retry: false, ...options })
}
const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 })
export const money = amount => amount == null ? 'Not available' : formatter.format(amount / 100)
export function message(cause) {
  const payload = cause?.response?.data
  return [payload?.error, payload?.error?.message, payload?.message, cause?.message]
    .find(value => typeof value === 'string' && value.trim()) ?? 'The request failed. Try again.'
}
