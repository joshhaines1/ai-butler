import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // *.remote.test.ts needs the real API; see vitest.remote.config.ts.
  test: { include: ['src/**/*.test.ts'], exclude: ['src/**/*.remote.test.ts'] },
});
