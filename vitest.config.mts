import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'

/** Bun bundles `.sql` imported `with { type: 'text' }`; Vitest needs the same as a module. */
const sqlAsText: Plugin = {
  name: 'sql-as-text',
  transform(code, id) {
    if (id.endsWith('.sql')) return { code: `export default ${JSON.stringify(code)}`, map: null }
  },
}

export default defineConfig({
  plugins: [sqlAsText],
  assetsInclude: [],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src/renderer'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Component tests opt in per file with `// @vitest-environment jsdom` (from phase 3 on).
  },
})
