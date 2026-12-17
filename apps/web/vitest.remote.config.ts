import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

/** The contract suite against the real API. Needs `supabase start`. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.remote.test.ts'],
    globalSetup: ['src/test/contract/stack.setup.ts'],
    testTimeout: 20_000,
  },
});
