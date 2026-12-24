import { defineConfig } from '@playwright/test'

// `pnpm release:try` tries the app that `pnpm release:mac` built, out of sight.
export default defineConfig({
  testDir: 'scripts',
  timeout: 150_000,
  expect: { timeout: 20_000 },
  // So a step that can't be done says which one it was.
  use: { actionTimeout: 20_000 },
  reporter: [['list']]
})
