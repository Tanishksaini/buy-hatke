import { defineConfig } from '@playwright/test'
import base from './playwright.config.js'

export default defineConfig({
  ...base,
  testMatch: 'observed.spec.js',
  use: { ...base.use, baseURL: 'http://127.0.0.1:5199' },
  webServer: [
    { command: 'node backend/tests/fixtures/start-shopping.mjs', url: 'http://127.0.0.1:4029/api/health', env: { QUICKCOMMERCE_SERVER_KEY: '', PORT: '4029' } },
    { command: 'node ../node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5199 --strictPort --configLoader native', cwd: './frontend', url: 'http://127.0.0.1:5199', env: { PRICEPILOT_API_TARGET: 'http://127.0.0.1:4029' } }
  ]
})
