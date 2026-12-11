import { CatalogProvider } from './catalog.js'
import { ShoppingDiscoveryProvider } from './shopping.js'
import { DatabaseProvider } from './database.js'
import { demoProducts } from './demo.js'
import { db, demo } from '../config.js'

const shoppingKey = process.env.SERPAPI_API_KEY?.trim() || process.env.SERPAPI_KEY?.trim()
export const shoppingConfigured = Boolean(shoppingKey && !/^(?:your(?:[ _-].*)?|replace(?:[ _-].*)?|changeme|placeholder|example|<.*>|\$\{.*\})$/i.test(shoppingKey))
export const shopping = !demo && shoppingConfigured ? new ShoppingDiscoveryProvider(shoppingKey) : null
export const catalog = demo ? new CatalogProvider(demoProducts) : db ? new DatabaseProvider() : new CatalogProvider([])
export const providers = [
  ...(demo ? [['Demo catalog', catalog]] : db ? [['Licensed catalog', catalog]] : []),
  ...(shopping ? [['Google Shopping discovery', shopping]] : [])
]
