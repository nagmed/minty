import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Dev через туннель (localhost.run и т.п.): домен каждый раз новый.
    allowedHosts: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
  // Туннели бесплатные и медленные — для проверки на устройстве собираем
  // production-бандл и отдаём его превью (мало запросов против ~150 у dev-сервера).
  preview: {
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
});
