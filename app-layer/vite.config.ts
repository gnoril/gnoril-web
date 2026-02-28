import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from 'vite-plugin-pwa'
// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: { enabled: true },
      manifest: {
        name: 'Gnoril',
        short_name: 'Gnoril',
        description: 'Gnoril — your intelligent reading companion',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/gnoril.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/gnoril.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Allow large bundles in the precache manifest (default limit is 2 MiB).
        // The main bundle is ~3.1 MB — raise the limit to unblock the build.
        // TODO: code-split Mermaid/Cytoscape heavy deps to reduce bundle size.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MiB
        // Don't intercept navigations to /auth/social/ — these must reach the
        // backend (API gateway → Kratos) for OAuth redirects to work.
        navigateFallbackDenylist: [/^\/auth\/social\//],
        // Cache API responses with NetworkFirst (fresh data preferred)
        runtimeCaching: [
          {
            urlPattern: /^\/(?:auth|users|books|settings|oauth|upload|uploads|notes|annotations|chat)\//,
            handler: 'NetworkOnly',
            options: {
              cacheName: 'api-cache',

              expiration: { maxEntries: 0, maxAgeSeconds: 0 },
            },
          },
          {
            urlPattern: /\.(?:js|css|woff2?|png|svg|jpg|ico)$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'static-assets' },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      '/auth': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/users': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/books': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/settings': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/oauth': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/upload': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/notes': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/annotations': { target: 'http://127.0.0.1:8085', changeOrigin: true },
      '/chat': { target: 'http://127.0.0.1:8085', changeOrigin: true },
    }
  }
})
