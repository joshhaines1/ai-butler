import js from '@eslint/js';
import globals from 'globals';
import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // Agent skills are third-party tooling, not part of the app.
  { ignores: ['dist', 'dev-dist', 'node_modules', 'test-results', 'playwright-report', '.agents', '.claude', '.continue'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  hooks.configs.flat['recommended-latest'],
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    // The UI talks to contracts only, so the backend can be swapped in one file.
    files: ['src/{app,components,features,lib,domain}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['dexie', '**/services/local/**', '**/services/mock/**', '**/services/weather/**'],
          message: 'Import from @/services instead.',
        }],
      }],
    },
  },
);
