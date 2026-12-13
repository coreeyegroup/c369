/**
 * Browser smoke tests (build plan Phase 1: "browser smoke test"). They expect the web app on E2E_BASE_URL
 * (default http://127.0.0.1:3100) with the API behind it, as in CI's smoke step, and DATABASE_URL for the global setup.
 * Run: npm run e2e   (in a container with a preinstalled Chromium, set PW_CHROMIUM_PATH to it).
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 30_000,
  expect: { timeout: 10_000 }, // first page loads after a cold start can be slow
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100',
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
