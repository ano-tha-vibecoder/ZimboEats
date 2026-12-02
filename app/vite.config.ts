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
      },
    }),
  ],
})
