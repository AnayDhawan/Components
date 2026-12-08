import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '**/.*/**', '**/dist/**', 'public/**', '**/*.gen.ts'],
  // ESLint still runs here, so its disable comments are not unused.
  options: { ...cloudflare.options, reportUnusedDisableDirectives: 'off' },
  rules: {
    // Style preferences this project does not enforce.
    curly: 'off',
    'preserve-caught-error': 'off',
    'quality/no-array-filter-map': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'unicorn/catch-error-name': 'off',
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/prefer-import-meta-properties': 'off',
    'unicorn/prefer-single-call': 'off',
    'unicorn/prefer-string-replace-all': 'off',
    'unicorn/prefer-top-level-await': 'off',
    // Logging to the console is intentional here.
    'no-console': 'off',
    // Type safety and framework rules, deferred: each finding needs its own decision.
    'typescript/require-array-sort-compare': 'off',
    // Temporary: fixed rule by rule in the commits that follow.
    'typescript/no-floating-promises': 'off',
  },
  overrides: [
    // The preset turns these back on per file type, so they are switched off again here.
    {
      files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
      rules: {
        'typescript/no-floating-promises': 'off',
      },
    },
  ],
});
