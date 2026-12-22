import { defineConfig } from '@playwright/test'

// End-to-end tests drive the built app (out/) with Playwright's Electron support: `pnpm test:e2e`
// builds it first. Each spec file launches its own copy, with a scratch user-data folder.
export default defineConfig({
  testDir: 'e2e',
  // Each file has its own app and beads project; e2e/app.ts keeps every window believing it has focus.
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { trace: 'retain-on-failure' }
})
