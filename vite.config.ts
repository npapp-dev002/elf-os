import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Independent dev/test servers must not race while rewriting dependency caches.
  cacheDir: process.env.ELFOS_VITE_CACHE_DIR || 'node_modules/.vite',
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    restoreMocks: true,
    css: false,
  },
})
