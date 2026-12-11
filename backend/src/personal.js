import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from './auth.js'
import { db } from './config.js'

export const account = Router()
account.use(['/wishlist', '/alerts', '/notifications', '/search-history'], authenticate)
account.get('/wishlist', async (req, res) => res.json(await db.wishlist.findMany({ where: { userId: req.user.id }, include: { variant: { include: { product: true } } }, take: 100, orderBy: { createdAt: 'desc' } })))
account.post('/wishlist', async (req, res) => {
  const variantId = z.string().min(1).max(100).parse(req.body.productId)
  const key = { variantId, userId: req.user.id }
  res.status(201).json(await db.wishlist.upsert({ where: { userId_variantId: key }, create: key, update: {} }))
})
account.delete('/wishlist/:id', async (req, res) => {
  await db.wishlist.deleteMany({ where: { userId: req.user.id, variantId: req.params.id } })
  res.sendStatus(204)
})
const alertFields = z.object({ target: z.number().int().min(1).max(2147483647), enabled: z.boolean().optional() })
account.get('/alerts', async (req, res) => res.json(await db.priceAlert.findMany({ where: { userId: req.user.id }, include: { variant: { include: { product: true } } }, take: 100 })))
account.post('/alerts', async (req, res) => {
  const { productId, retailerId, ...values } = alertFields.extend({ productId: z.string().min(1).max(100), retailerId: z.string().max(100).default('') }).parse(req.body)
  const key = { variantId: productId, userId: req.user.id, retailerId }
  res.status(201).json(await db.priceAlert.upsert({ where: { userId_variantId_retailerId: key }, create: { ...key, ...values }, update: values }))
})
account.patch('/alerts/:id', async (req, res) => res.json(await db.priceAlert.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: alertFields.partial().parse(req.body) })))
account.delete('/alerts/:id', async (req, res) => {
  await db.priceAlert.deleteMany({ where: { id: req.params.id, userId: req.user.id } })
  res.sendStatus(204)
})
account.get('/notifications', async (req, res) => res.json(await db.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50 })))
account.patch('/notifications/:id/read', async (req, res) => {
  await db.notification.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { readAt: new Date() } })
  res.sendStatus(204)
})
account.get('/search-history', async (req, res) => res.json(await db.searchHistory.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50 })))

export const admin = Router()
admin.get('/analytics', async (_req, res) => {
  const [searches, users, alerts, outboundClicks, providerFailures] = await Promise.all([
    db.searchHistory.count(), db.user.count(), db.priceAlert.count({ where: { enabled: true } }), db.affiliateClick.count(), db.providerRequestLog.count({ where: { success: false } })
  ])
  res.json({ searches, users, alerts, outboundClicks, providerFailures })
})
admin.get('/providers', async (_req, res) => res.json(await db.retailer.findMany({ take: 100 })))
admin.patch('/providers/:id', async (req, res) => {
  const data = z.object({ enabled: z.boolean() }).parse(req.body)
  const [retailer] = await db.$transaction([
    db.retailer.update({ where: { id: req.params.id }, data }),
    db.adminAuditLog.create({ data: { userId: req.user.id, action: 'retailer status', details: { retailer: req.params.id, ...data } } })
  ])
  res.json(retailer)
})
admin.get('/jobs', async (_req, res) => res.json(await db.backgroundJob.findMany({ take: 50, orderBy: { updatedAt: 'desc' } })))
admin.get('/product-matches', async (_req, res) => res.json(await db.productMatch.findMany({ take: 50, orderBy: { createdAt: 'desc' } })))
