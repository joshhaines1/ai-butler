import { defineConfig } from 'vitest/config';

// Integration tests: they need `supabase start` and talk to the real local stack.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 20_000 } });
