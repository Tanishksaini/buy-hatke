import { Queue, Worker } from 'bullmq'
import Redis from 'ioredis'
import { db } from '../config.js'
import { catalog } from '../providers/registry.js'
import { compareListings } from '../pricing/price.js'
import { matchProduct } from '../matching/identity.js'

if (!db || !process.env.REDIS_URL) throw new Error('Tracking requires PostgreSQL, Redis and live mode')
const connection = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null })
const queue = new Queue('tracking', { connection })
const interval = Number(process.env.TRACKING_INTERVAL_MS || 3600000)
if (!Number.isSafeInteger(interval) || interval < 60000) throw new Error('Invalid TRACKING_INTERVAL_MS')
const cooldown = 24 * 3600000

async function scan(job) {
  const jobId = String(job.id)
  await db.backgroundJob.upsert({ where: { id: jobId }, create: { id: jobId, status: 'running' }, update: { status: 'running' } })
  try {
    let cursor
    while (true) {
      const batch = await db.retailerListing.findMany({
        where: { trackingAllowed: true, verified: true, expiresAt: { gt: new Date() }, retailer: { enabled: true } },
        select: { id: true, variantId: true },
        take: 50, orderBy: { id: 'asc' }, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
      })
      if (!batch.length) break
      for (const record of batch) {
        const product = await catalog.getProductDetails(record.variantId)
        if (!product) continue
        const listing = compareListings(product, product.listings, matchProduct).find(item => item.id === record.id)
        if (!listing?.ranked) continue
        const observedAt = new Date(listing.checkedAt)
        const payable = listing.pricing.payable
        const cutoff = new Date(Date.now() - cooldown)
        await db.$transaction(async tx => {
          await tx.priceSnapshot.upsert({
            where: { listingId_observedAt: { listingId: listing.id, observedAt } },
            create: { listingId: listing.id, observedAt, payable }, update: {}
          })
          const alerts = await tx.priceAlert.findMany({ where: {
            variantId: record.variantId, enabled: true, target: { gte: payable },
            AND: [{ OR: [{ retailerId: '' }, { retailerId: listing.retailerId }] }, { OR: [{ lastNotifiedAt: null }, { lastNotifiedAt: { lt: cutoff } }] }]
          }, include: { user: { select: { preferences: true } } } })
          for (const alert of alerts) {
            if (alert.user.preferences.inApp === false) continue
            const dedupeKey = alert.id + ':' + listing.id + ':' + observedAt.toISOString()
            if (await tx.notification.findUnique({ where: { dedupeKey } })) continue
            const changed = await tx.priceAlert.updateMany({
              where: { id: alert.id, enabled: true, target: { gte: payable }, OR: [{ lastNotifiedAt: null }, { lastNotifiedAt: { lt: cutoff } }] },
              data: { lastNotifiedAt: new Date() }
            })
            if (changed.count) await tx.notification.create({ data: { userId: alert.userId, dedupeKey, message: product.title + ' reached your target at ' + listing.retailer + '.' } })
          }
        })
      }
      cursor = batch.at(-1).id
    }
    await db.backgroundJob.update({ where: { id: jobId }, data: { status: 'completed' } })
  } catch (cause) {
    await db.backgroundJob.update({ where: { id: jobId }, data: { status: 'failed' } })
    throw cause
  }
}
const worker = new Worker('tracking', scan, { connection, concurrency: 1 })
worker.on('error', cause => console.error('Tracking worker error', cause.name))
await queue.upsertJobScheduler('catalog-tracking', { every: interval }, {
  name: 'check-catalog', opts: { attempts: 3, backoff: { type: 'exponential', delay: 10000 }, removeOnComplete: 100, removeOnFail: 100 }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  await worker.close()
  await queue.close()
  await connection.quit()
  await db.$disconnect()
})
