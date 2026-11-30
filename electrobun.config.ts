import type { ElectrobunConfig } from 'electrobun'

/**
 * The desktop app (ARCHITECTURE §2). `bun run build:web` (Vite) builds the pages into
 * `out/renderer` first; they're copied in as views and served by main's local server.
 */
export default {
  app: {
    name: 'Sprawl',
    identifier: 'dev.sprawl.app',
    version: '0.0.0',
  },
  build: {
    mainProcess: 'bun',
    bun: { entrypoint: 'src/main/index.ts' },
    copy: {
      'out/renderer': 'views/renderer',
      'resources/icon.ico': 'views/assets/icon.ico',
      'resources/tray.ico': 'views/assets/tray.ico',
    },
    win: {
      icon: 'build/icon.ico',
    },
  },
  runtime: {
    exitOnLastWindowClosed: false,
  },
} satisfies ElectrobunConfig
