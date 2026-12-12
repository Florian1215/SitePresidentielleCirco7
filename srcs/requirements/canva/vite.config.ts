import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// En Docker, le service nginx envoie déjà /api et /media à Django et /site au frontend du site : ces proxys ne
// servent que hors Docker (npm run dev), avec API_PROXY_TARGET=http://localhost:8000 et SITE_PROXY_TARGET=http://localhost:4200.
const backend = process.env.API_PROXY_TARGET ?? 'http://backend:8000';
const site = process.env.SITE_PROXY_TARGET ?? 'http://frontend:4200';
const proxied = { target: backend, changeOrigin: false, secure: false };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 4300,
    strictPort: true,
    allowedHosts: true,
    watch: process.env.VITE_POLL ? { usePolling: true, interval: 1000 } : undefined,
    proxy: {
      '/api': proxied,
      '/media': proxied,
      // Photos, logos et polices du site, servis depuis la même origine (sinon l'export du dessin serait bloqué)
      '/site': { target: site, changeOrigin: true, rewrite: (p) => p.replace(/^\/site/, '') },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 900,
  },
});
