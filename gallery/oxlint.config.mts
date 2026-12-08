import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '**/.*/**', '**/dist/**', 'public/**', '**/*.gen.ts'],
  // ESLint still runs here, so its disable comments are not unused.
  options: { ...cloudflare.options, reportUnusedDisableDirectives: 'off' },
  rules: {
    // Async event handlers are normal in React; other promise misuse is still reported.
    '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
    // Style preferences this project does not enforce.
    curly: 'off',
    'import/consistent-type-specifier-style': 'off',
    'quality/no-array-filter-map': 'off',
    'quality/no-known-value-widening': 'off',
    'typescript/array-type': 'off',
    'unicorn/catch-error-name': 'off',
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/numeric-separators-style': 'off',
    'unicorn/prefer-dom-node-append': 'off',
    'unicorn/prefer-import-meta-properties': 'off',
    'unicorn/prefer-node-protocol': 'off',
    // Logging to the console is intentional here.
    'no-console': 'off',
    // Type safety and framework rules, deferred: each finding needs its own decision.
    'react/exhaustive-deps': 'off',
    'react/immutability': 'off',
    'react/no-unescaped-entities': 'off',
    'react/purity': 'off',
    'typescript/no-non-null-assertion': 'off',
    'typescript/no-unsafe-member-access': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
    // Temporary: fixed rule by rule in the commits that follow.
    'no-useless-assignment': 'off',
  },
});
