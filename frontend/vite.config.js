import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    // maplibre-gl v5 is pure ESM with a relative ./maplibre-gl-worker.mjs worker;
    // excluding it from pre-bundling avoids 504s on the worker in dev.
    exclude: ['maplibre-gl'],
  },
  server: {
    // Allow instant HTTPS tunnel hostnames (e.g. trycloudflare.com) for mobile testing.
    allowedHosts: true,
    // Same origin for the browser, so the backend needs no CORS.
    proxy: {
      '/auth': 'http://localhost:8080',
      '/api': 'http://localhost:8080',
      // No changeOrigin: the backend checks the browser's Origin (http://localhost:5173).
      '/ws': { target: 'http://localhost:8080', ws: true },
    },
  },
})
