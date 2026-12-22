import { defineConfig } from '@playwright/test'

// `pnpm screenshots` retakes the README's pictures.
export default defineConfig({ testDir: 'docs', expect: { timeout: 20_000 }, reporter: [['list']] })
