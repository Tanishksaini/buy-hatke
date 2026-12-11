import { Router } from 'express'
import { randomBytes, createHash } from 'node:crypto'
import jwt from 'jsonwebtoken'
import argon2 from 'argon2'
import { OAuth2Client } from 'google-auth-library'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { db, error, origin } from './config.js'

const secret = process.env.JWT_SECRET
const secure = process.env.NODE_ENV === 'production'
const cookie = { sameSite: 'strict', secure, httpOnly: true, path: '/api/auth' }
const hash = value => createHash('sha256').update(value).digest('hex')
const credentials = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(12).max(128) })
const access = user => jwt.sign({ sub: user.id }, secret, { algorithm: 'HS256', expiresIn: '15m', audience: 'pricepilot' })
const publicUser = ({ id, email, role, preferences }) => ({ id, email, role, preferences })
const verify = token => jwt.verify(token, secret, { algorithms: ['HS256'], audience: 'pricepilot' })
const maxAge = 14 * 86400 * 1000

async function session(dbClient, user) {
  const token = randomBytes(32).toString('base64url')
  await dbClient.refreshToken.create({ data: { hash: hash(token), userId: user.id, expiresAt: new Date(Date.now() + maxAge) } })
  return token
}

function sendSession(res, user, token) {
  res.cookie('refresh', token, { ...cookie, maxAge }).json({ accessToken: access(user), user: publicUser(user) })
}

export async function authenticate(req, _res, next) {
  if (!db || !secret || secret.length < 32 || !req.headers.authorization?.startsWith('Bearer ')) throw error(401, 'Sign in to continue')
  let payload
  try { payload = verify(req.headers.authorization.slice(7)) } catch { throw error(401, 'Session expired') }
  req.user = await db.user.findUnique({ where: { id: payload.sub } })
  if (!req.user) throw error(401, 'Session expired')
  next()
}

export const auth = Router()
auth.use((req, _res, next) => {
  if (!db || secret?.length < 32 || !secret) throw error(503, 'Accounts require PostgreSQL and JWT configuration')
  if (req.headers.origin && req.headers.origin !== origin) throw error(403, 'Origin forbidden')
  next()
})
auth.post('/register', async (req, res) => {
  const { email, password } = credentials.parse(req.body)
  const user = await db.user.create({ data: { email, password: await argon2.hash(password) } })
  sendSession(res.status(201), user, await session(db, user))
})
auth.post('/login', async (req, res) => {
  const { email, password } = credentials.parse(req.body)
  const user = await db.user.findUnique({ where: { email } })
  if (!user?.password || !await argon2.verify(user.password, password)) throw error(401, 'Email or password is incorrect')
  sendSession(res, user, await session(db, user))
})
auth.post('/google', async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) throw error(503, 'Google sign-in is unavailable')
  const { credential } = z.object({ credential: z.string().min(1).max(4096) }).parse(req.body)
  let payload
  try { payload = (await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId })).getPayload() }
  catch { throw error(401, 'Google credential is invalid') }
  if (!payload.email_verified || !payload.email) throw error(401, 'Google email is unverified')
  const user = await db.user.upsert({ where: { googleSub: payload.sub }, create: { email: payload.email.toLowerCase(), googleSub: payload.sub }, update: {} })
  sendSession(res, user, await session(db, user))
})
auth.post('/refresh', async (req, res) => {
  if (!req.cookies.refresh) throw error(401, 'Session expired')
  const result = await db.$transaction(async tx => {
    const tokenHash = hash(req.cookies.refresh)
    const record = await tx.refreshToken.findUnique({ where: { hash: tokenHash }, include: { user: true } })
    if (!record || record.expiresAt <= new Date()) throw error(401, 'Session expired')
    if (!(await tx.refreshToken.deleteMany({ where: { hash: tokenHash } })).count) throw error(401, 'Session expired')
    return { user: record.user, token: await session(tx, record.user) }
  })
  sendSession(res, result.user, result.token)
})
auth.post('/logout', async (req, res) => {
  if (req.cookies.refresh) await db.refreshToken.deleteMany({ where: { hash: hash(req.cookies.refresh) } })
  res.clearCookie('refresh', cookie).sendStatus(204)
})
auth.get('/profile', authenticate, (req, res) => res.json(publicUser(req.user)))
auth.patch('/profile', authenticate, async (req, res) => {
  const preferences = z.object({ bank: z.string().max(60).optional(), method: z.string().max(40).optional(), categories: z.array(z.string().max(60)).max(12).optional(), inApp: z.boolean().optional() }).parse(req.body)
  const user = await db.user.update({ where: { id: req.user.id }, data: { preferences: { ...req.user.preferences, ...preferences } } })
  res.json(publicUser(user))
})
auth.delete('/profile', authenticate, async (req, res) => {
  await db.user.delete({ where: { id: req.user.id } })
  res.clearCookie('refresh', cookie).sendStatus(204)
})
auth.post('/forgot-password', async (req, res) => {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) throw error(503, 'Password reset email is unavailable')
  const email = credentials.shape.email.parse(req.body.email)
  const user = await db.user.findUnique({ where: { email } })
  if (user?.password) {
    const token = randomBytes(32).toString('base64url')
    await db.refreshToken.create({ data: { hash: hash('reset:' + token), userId: user.id, expiresAt: new Date(Date.now() + 1800000) } })
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM, to: email, subject: 'Reset your PricePilot password', text: origin + '/profile#reset=' + token })
  }
  res.sendStatus(204)
})
auth.post('/reset-password', async (req, res) => {
  const { token, password } = z.object({ token: z.string().length(43), password: credentials.shape.password }).parse(req.body)
  const passwordHash = await argon2.hash(password)
  await db.$transaction(async tx => {
    const tokenHash = hash('reset:' + token)
    const record = await tx.refreshToken.findUnique({ where: { hash: tokenHash } })
    if (!record || record.expiresAt <= new Date() || !(await tx.refreshToken.deleteMany({ where: { hash: tokenHash } })).count) throw error(400, 'Reset link expired')
    await tx.user.update({ where: { id: record.userId }, data: { password: passwordHash } })
    await tx.refreshToken.deleteMany({ where: { userId: record.userId } })
  })
  res.sendStatus(204)
})
