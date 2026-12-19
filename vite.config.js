import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

// Build number shown in the footer / login page, like "Build 12 · Dec 2026". Edit build.json (the number goes up with every update).
let BUILD_NO = '1'
try { BUILD_NO = String(JSON.parse(readFileSync(new URL('./build.json', import.meta.url), 'utf8')).build) } catch { /* keep default */ }
const BUILD_DATE = new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })   // e.g. "Dec 2026"

export default defineConfig({
  define: {
    __BUILD_NO__: JSON.stringify(BUILD_NO),
    __BUILD_DATE__: JSON.stringify(BUILD_DATE),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      workbox: {
        importScripts: ['push-sw.js'],   // Web Push handler for riders
        navigateFallbackDenylist: [/^\/api/],
        runtimeCaching: [
          {   // menu / logo photos from Supabase Storage → work offline
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/public/'),
            handler: 'CacheFirst',
            options: { cacheName: 'sb-images', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
      manifest: {
        name: 'SmartBiz Restaurant Management System',
        short_name: 'SmartBiz',
        description: 'SmartBiz Restaurant Management System',
        theme_color: '#0a0f16',
        background_color: '#0a0f16',
        display: 'standalone',
        start_url: '/',
        orientation: 'any',
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ]
      }
    })
  ],
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react':    ['react', 'react-dom', 'react-router-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-charts':   ['recharts'],
          'vendor-pdf':      ['jspdf', 'jspdf-autotable', 'xlsx'],
          'vendor-ui':       ['react-hot-toast', 'lucide-react', 'date-fns', 'clsx'],
        }
      }
    }
  }
})
