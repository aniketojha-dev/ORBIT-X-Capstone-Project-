import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run preview` serves the production build with the same security
// headers Vercel sends (vercel.json), so the Content-Security-Policy can be
// checked locally before it ships.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf-8'))
const siteHeaders = Object.fromEntries(
  (vercel.headers.find((h) => h.source === '/(.*)')?.headers || []).map((h) => [h.key, h.value]),
)

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    restoreMocks: true,
  },
  preview: {
    port: 4173,
    headers: siteHeaders,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // maplibre-gl alone is ~800 kB (218 kB gzipped). It is split into its own
    // file, only needed on the two map pages, prefetched when idle and cached
    // for a year, so the size warning is expected for that one file.
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks: {
          'maplibre': ['maplibre-gl'],
        },
      },
    },
  },
})
