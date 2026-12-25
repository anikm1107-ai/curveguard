import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  server: {
    proxy: {
      '/geniffy': {
        target: 'https://api.geniffy.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/geniffy/, '/v1'),
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 800
  }
})