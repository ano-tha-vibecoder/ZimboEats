import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Zimbo Eats',
        short_name: 'Zimbo Eats',
        description: 'Home-cooked food from students and cooks near your campus.',
        theme_color: '#0b8a43',
        background_color: '#0b8a43',
        display: 'standalone',
        start_url: '/',
        icons: [
          // TODO before launch: add 192/512 PNG + maskable icons (some Android launchers ignore SVG).
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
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
