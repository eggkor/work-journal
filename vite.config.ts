import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Only src unit tests; the e2e/*.spec.ts files are Playwright's, not Vitest's.
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
})
