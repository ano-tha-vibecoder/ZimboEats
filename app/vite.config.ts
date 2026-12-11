import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Crash reports name the deployed commit (Vercel sets VERCEL_GIT_COMMIT_SHA during builds).
  define: { 'import.meta.env.VITE_RELEASE': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? '') },
  resolve: {
    alias: {
      // react-iconly's `module` entry is a 478 KB single file that can't be tree-shaken.
      // Its per-icon ESM build (index.mjs + chunks) can, so only the ~30 icons we use ship.
      'react-iconly': 'react-iconly/dist/index.mjs',
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Zimbo Eats',
        short_name: 'Zimbo Eats',
        description: 'Home-cooked food from students and cooks near your campus.',
        theme_color: '#0b8a43',
        background_color: '#0b8a43',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Push + notification-click handlers live in public/push-sw.js.
        importScripts: ['/push-sw.js'],
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Food photos: cache on first view so browsing stays fast on campus data bundles.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/food/'),
            handler: 'CacheFirst',
            options: { cacheName: 'food-photos', expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          // Cooks' own food photos (Supabase Storage). File names change on every upload, so cache-first is safe.
          {
            urlPattern: ({ url }) => url.pathname.includes('/storage/v1/object/public/food-photos/'),
            handler: 'CacheFirst',
            options: { cacheName: 'cook-photos', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
          // OpenStreetMap tiles for live tracking: the campus area is re-used on every order.
          {
            urlPattern: ({ url }) => url.hostname === 'tile.openstreetmap.org',
            handler: 'CacheFirst',
            options: { cacheName: 'map-tiles', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 7 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
})
