import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import Redis from 'ioredis'

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) })
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) })
const env = process.env
export const demo = env.DEMO_MODE?.trim().toLowerCase() === 'true'
export const origin = env.APP_ORIGIN || 'http://localhost:5173'
export const db = !demo && env.DATABASE_URL ? new PrismaClient() : null
export const redis = !demo && env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true }) : null
redis?.on('error', () => {})
export const error = (status, message, code) => Object.assign(new Error(message), { status, code })
