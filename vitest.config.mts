import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

const { version } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8'),
) as { version: string }

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: [
      // As in electron.vite.config.ts: shadcn's bare `cn` import gets Sprawl's merger.
      { find: /^cn$/, replacement: resolve(import.meta.dirname, 'src/renderer/lib/cn.ts') },
      { find: '@shared', replacement: resolve(import.meta.dirname, 'src/shared') },
      { find: '@', replacement: resolve(import.meta.dirname, 'src/renderer') },
    ],
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    // Component tests opt in per file with `// @vitest-environment jsdom` (from phase 3 on).
  },
})
