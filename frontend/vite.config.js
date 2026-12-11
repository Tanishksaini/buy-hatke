import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

const envDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, 'PRICEPILOT_API_TARGET')
  const proxy = { '/api': env.PRICEPILOT_API_TARGET || 'http://127.0.0.1:4000' }

  return {
    envDir,
    plugins: [react(), tailwind()],
    build: { rollupOptions: { output: { manualChunks: { charts: ['recharts'], motion: ['framer-motion'] } } } },
    server: { proxy },
    preview: { proxy }
  }
})
