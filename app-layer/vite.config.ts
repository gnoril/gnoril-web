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
    tailwindcss()
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      '/auth': { target: 'http://localhost:8085', changeOrigin: true },
      '/users': { target: 'http://localhost:8085', changeOrigin: true },
      '/books': { target: 'http://localhost:8085', changeOrigin: true },
      '/settings': { target: 'http://localhost:8085', changeOrigin: true },
      '/oauth': { target: 'http://localhost:8085', changeOrigin: true },
      '/upload': { target: 'http://localhost:8085', changeOrigin: true },
      '/uploads': { target: 'http://localhost:8085', changeOrigin: true },
      '/notes': { target: 'http://localhost:8085', changeOrigin: true },
      '/annotations': { target: 'http://localhost:8085', changeOrigin: true },
      '/chat': { target: 'http://localhost:8085', changeOrigin: true },
    }
  }
})
