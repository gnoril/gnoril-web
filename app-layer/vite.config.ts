import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from "path"
import tailwindcss from "@tailwindcss/vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
    tailwindcss(),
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
  },
  preview: {
    host: '0.0.0.0',
    port: 8080,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: `http://${process.env.API_GATEWAY_HOST || '127.0.0.1'}:8085`,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
      '/uploads': {
        target: `http://${process.env.API_GATEWAY_HOST || '127.0.0.1'}:8085`,
        changeOrigin: true,
      },
    },
  },
})
