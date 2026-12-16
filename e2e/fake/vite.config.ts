import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config';

/** The app, with a fake vision model in place of the tagger. For tests only. */
export default mergeConfig(base, defineConfig({
  plugins: [{
    name: 'fake-ai',
    enforce: 'pre',
    resolveId: (id: string) => (id === './mock/tagger' ? fileURLToPath(new URL('./tagger.ts', import.meta.url)) : undefined),
  }],
  build: { outDir: 'node_modules/.cache/fake-ai', emptyOutDir: true },
}));
