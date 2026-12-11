import { request } from 'node:https'
import { lookup } from 'node:dns/promises'
import { BlockList, isIPv4 } from 'node:net'
import { parseRetailerUrl } from './url.js'

const shortHosts = {
  'amzn.in': 'amazon', 'amzn.to': 'amazon', 'a.co': 'amazon',
  'dl.flipkart.com': 'flipkart', 'fkrt.it': 'flipkart'
}
const blocked = new BlockList()
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]) blocked.addSubnet(address, bits)

function shortFamily(url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  return Object.hasOwn(shortHosts, url.hostname) ? shortHosts[url.hostname] : null
}

export function isRetailerShortLink(value) {
  try {
    const url = new URL(value)
    return Boolean(shortFamily(url) && url.pathname !== '/')
  } catch { return false }
}

function getRedirect(url, address, signal) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: 'GET', agent: false, autoSelectFamily: false, family: 4, signal, maxHeaderSize: 8192,
      lookup: (_host, _options, callback) => callback(null, address, 4)
    }, res => {
      resolve({ status: res.statusCode, location: res.headers.location })
      res.destroy()
    })
    req.on('error', reject)
    req.end()
  })
}

export async function publicAddress(url, dns, signal) {
  const records = await new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve().then(() => dns(url.hostname, { all: true, family: 4 })).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
  })
  if (!records.length || records.some(({ address }) => !isIPv4(address) || blocked.check(address))) throw new Error('Short-link DNS did not return public IPv4 addresses.')
  return records[0].address
}

export async function resolveRetailerShortLink(value, { dns = lookup, redirect = getRedirect } = {}) {
  let current = new URL(value)
  const family = shortFamily(current)
  if (!family || current.pathname === '/') throw new Error('Invalid retailer short link.')
  const signal = AbortSignal.timeout(6000)
  const visited = new Set()
  for (let hop = 0; hop < 5; hop++) {
    if (visited.has(current.href)) throw new Error('Short-link redirect loop.')
    visited.add(current.href)
    const address = await publicAddress(current, dns, signal)
    const { status, location } = await redirect(current, address, signal)
    if (![301, 302, 303, 307, 308].includes(status) || !location) throw new Error('Short-link service returned HTTP ' + status + ' without a product redirect.')
    const next = new URL(location, current)
    if (next.protocol !== 'https:' || next.username || next.password || next.port) throw new Error('Invalid short-link redirect.')
    if (shortFamily(next) === family && next.pathname !== '/') {
      current = next
      continue
    }
    const product = parseRetailerUrl(next.href)
    const correctRetailer = family === 'amazon' ? ['amazon.in', 'amazon.com'].includes(product.domain) : product.domain === 'flipkart.com'
    if (!correctRetailer || !product.id) throw new Error('Short link did not lead to a matching retailer product.')
    return product
  }
  throw new Error('Short-link redirect limit exceeded.')
}
