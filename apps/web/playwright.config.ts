import { defineConfig, devices } from '@playwright/test';

const PORT = 4319;
export const FAKE_AI_PORT = 4321;
const sizes = {
  phone: { chromium: devices['Pixel 7'], webkit: devices['iPhone 13'] },
  tablet: {
    chromium: { ...devices['Desktop Chrome'], viewport: { width: 810, height: 1080 }, hasTouch: true },
    webkit: { ...devices['iPad (gen 7)'] },
  },
  desktop: {
    chromium: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    webkit: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
  },
};

export default defineConfig({
  testDir: './e2e',
  // Those run against the real backend: playwright.remote.config.ts.
  testIgnore: ['remote/**'],
  timeout: 75_000,
  // Shared CI runners occasionally stall the browser outright; one retry absorbs that without hiding real failures.
  retries: process.env.CI ? 1 : 0,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block', trace: 'retain-on-failure' },
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: false,
      timeout: 90_000,
    },
    {
      // The same app with a scriptable fake vision model.
      command: `npx vite build --config e2e/fake/vite.config.ts && npx vite preview --config e2e/fake/vite.config.ts --port ${FAKE_AI_PORT} --strictPort`,
      port: FAKE_AI_PORT,
      reuseExistingServer: false,
      timeout: 90_000,
    },
  ],
  projects: Object.entries(sizes).flatMap(([size, engines]) =>
    Object.entries(engines).map(([engine, device]) => ({ name: `${size}-${engine}`, use: { ...device } }))),
});
