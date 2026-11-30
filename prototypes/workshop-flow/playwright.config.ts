import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const origin = 'http://127.0.0.1:5180'

export default defineConfig({
  testDir: './tests',
  testMatch: 'flow.spec.ts',
  outputDir: '../../test-results/workshop-flow',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Full-document axe scans run in all five projects without exhausting memory.
  workers: 2,
  timeout: 60_000,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../../artifacts/workshop-flow/playwright-report' }],
  ],
  use: {
    baseURL: origin,
    locale: 'en-US',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    {
      name: 'mobile-chromium',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', viewport: { width: 390, height: 844 } },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 1000 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5180 --strictPort',
    env: { ELFOS_VITE_CACHE_DIR: 'node_modules/.vite-workshop-flow' },
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: `${origin}/prototypes/workshop-flow/index.html`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
})
