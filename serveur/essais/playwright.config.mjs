import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch: 'service.spec.mjs',
  workers: 1,
  retries: 0,
  repeatEach: 1,
  forbidOnly: true,
  timeout: 85000,
  globalTimeout: 360000,
  reporter: [['json']],
  outputDir: process.env.SERVICE_ETAT ? new URL('./sorties', `file://${process.env.SERVICE_ETAT}`).pathname : undefined,
})
