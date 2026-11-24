import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'
import extensionBoundaries from './eslint-rules/extension-boundaries.js'

/** Hex or rgb()/rgba() literal that is not merely a var(--token, fallback) */
const RAW_COLOR = '/^(?!.*var\\()(.*#[0-9a-fA-F]{3,8}\\b|.*rgba?\\()/'

export default defineConfig([
  globalIgnores(['dist', '.temp', '.zanatomy_import']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // Architecture: executable version of the rules in docs/ARCHITECTURE.md
    files: ['src/**/*.{ts,tsx}', 'extensions/**/*.{ts,tsx}'],
    plugins: { '3dns': { rules: { 'extension-boundaries': extensionBoundaries } } },
    rules: {
      '3dns/extension-boundaries': 'error',
      // Theme: DOM styles take colors from theme tokens (var(--...)), never raw values.
      // 'warn' while existing panels are migrated; flip to 'error' once the count hits zero.
      'no-restricted-syntax': ['warn', {
        selector: `JSXAttribute[name.name='style'] Literal[value=${RAW_COLOR}]`,
        message: 'Raw color in a style prop. Use a theme token: var(--accent-active), var(--ui-border), ...'
      }],
    },
  },
])
