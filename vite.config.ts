import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],
  // Served from https://eggkor.github.io/work-journal/, a subpath, so the
  // Pages deploy build needs the repo name as a base — set only by the
  // deploy workflow (see .github/workflows/ci.yml). Every other build
  // (local, e2e's `vite preview`) stays at "/" so local URLs don't change.
  base: process.env.GITHUB_PAGES ? '/work-journal/' : '/',
  // Only src unit tests; the e2e/*.spec.ts files are Playwright's, not Vitest's.
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
}))
