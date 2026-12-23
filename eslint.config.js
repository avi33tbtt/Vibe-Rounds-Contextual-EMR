const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
  { files: ['**/*.js'], languageOptions: { sourceType: 'commonjs', globals: globals.node } },
  {
    files: ['apps/web/src/**/*.{js,jsx}', 'apps/web/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.browser, process: 'readonly' },
      parserOptions: { ecmaFeatures: { jsx: true } }
    },
    // core ESLint does not see components used only in JSX
    rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z]' }] }
  }
];
