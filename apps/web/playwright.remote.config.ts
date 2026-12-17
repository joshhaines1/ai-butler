/**
 * The app against the real API and local Supabase: the full-backend mode. Needs `supabase start`.
 * Run with `npm run test:e2e:remote`. The demo-mode suite is playwright.config.ts.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const root = fileURLToPath(new URL('../..', import.meta.url));
const WEB_PORT = 4322;
const API_PORT = 8798;

function readStack(): Record<string, string> {
  try {
    return JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch {
    throw new Error('Local Supabase is not running. Start it with `supabase start` from the repo root.');
  }
}
const stack = readStack();
const publishableKey = stack.PUBLISHABLE_KEY ?? stack.ANON_KEY!;
export const API_URL = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: './e2e/remote',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${WEB_PORT}`, serviceWorkers: 'block', trace: 'retain-on-failure' },
  webServer: [
    {
      // API_COMMAND runs something else, such as the production bundle in CI.
      command: process.env.API_COMMAND ?? 'npx tsx apps/api/src/server.ts',
      cwd: root,
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: stack.DB_URL!,
        SUPABASE_URL: stack.API_URL!,
        SUPABASE_PUBLISHABLE_KEY: publishableKey,
        WEB_ORIGINS: `http://localhost:${WEB_PORT}`,
        // A scripted stand-in vision model, so guessing runs through the API end to end.
        BUTLER_TAGGER: 'fake',
        BUTLER_ALLOW_FAKE_AI: 'true',
        BUTLER_FAKE_TAGGER_DELAY_MS: '2500',
      },
    },
    {
      // Its own output folder, so it never mixes with the demo build in dist/.
      command: `npx vite build --outDir node_modules/.cache/remote-e2e --emptyOutDir && npx vite preview --outDir node_modules/.cache/remote-e2e --port ${WEB_PORT} --strictPort`,
      port: WEB_PORT,
      reuseExistingServer: false,
      timeout: 90_000,
      env: {
        VITE_SUPABASE_URL: stack.API_URL!,
        VITE_SUPABASE_PUBLISHABLE_KEY: publishableKey,
        VITE_API_URL: API_URL,
      },
    },
  ],
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone-webkit', use: { ...devices['iPhone 13'] } },
  ],
});
