import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const workerTarget = 'http://localhost:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': workerTarget,
      '/health': workerTarget,
      '/bot': workerTarget,
    },
  },
  preview: {
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': workerTarget,
      '/health': workerTarget,
      '/bot': workerTarget,
    },
  },
});
