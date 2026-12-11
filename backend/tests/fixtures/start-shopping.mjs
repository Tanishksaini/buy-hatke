import { fixtureFetch } from './serpapi.js'
globalThis.fetch = fixtureFetch
process.env.SERPAPI_API_KEY = 'fixture-only'
process.env.DEMO_MODE = 'false'
process.env.DATABASE_URL = ''
process.env.REDIS_URL = ''
const { app } = await import('../../src/index.js')
app.listen(Number(process.env.PORT), '127.0.0.1')
