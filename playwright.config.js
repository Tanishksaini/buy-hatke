import { defineConfig } from '@playwright/test'

const browser = process.env.PRICEPILOT_BROWSER_PATH
export default defineConfig({
  testDir: './e2e',
  testMatch: 'shopping.spec.js',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5198', launchOptions: browser ? { executablePath: browser } : {}, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node backend/src/index.js', url: 'http://127.0.0.1:4028/api/health', env: { DEMO_MODE: 'true', QUICKCOMMERCE_SERVER_KEY: '', PORT: '4028' } },
    { command: 'node ../node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5198 --strictPort --configLoader native', cwd: './frontend', env: { PRICEPILOT_API_TARGET: 'http://127.0.0.1:4028' }, url: 'http://127.0.0.1:5198' }
  ],
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1100 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }
  ]
})
