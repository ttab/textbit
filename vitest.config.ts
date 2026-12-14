import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: false,
    environment: 'jsdom',
    setupFiles: './__tests__/_vitest.setup.ts',
    css: true,
    taskTitleValueFormatTruncate: 0,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './lib'),
    },
  },
})
