import { defineConfig } from '@playwright/test'

const external = process.env.PLAYWRIGHT_BASE_URL
const baseURL = external ?? 'http://127.0.0.1:4180'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  testIgnore: '**/offline.spec.ts',
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1000, height: 650 },
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: ['--disable-dev-shm-usage'],
    },
  },
  webServer: external ? undefined : {
    command: 'npm run dev',
    url: `${baseURL}/status`,
    timeout: 30_000,
    env: { PORT: '3199', CLIENT_PORT: '4180', DB_PATH: ':memory:' },
  },
})
