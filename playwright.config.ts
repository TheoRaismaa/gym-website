import { defineConfig, devices } from '@playwright/test';

/** Needs a built app with a test database behind it: E2E_URL, and E2E_INVITES with one unused code per test run. */
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  // Chromium can't finish downloads into a Windows folder shared with a container, so this can be moved.
  outputDir: process.env.E2E_OUTPUT ?? './test-results',
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:4173', trace: 'retain-on-failure' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'phone-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
});
