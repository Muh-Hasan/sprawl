<p align="center">
  <img src="docs/readme-header.svg" alt="Sprawl" width="100%" />
</p>

Sticky notes, to-dos, Notion-style notes, Excalidraw sketches and a daily log, all on one open canvas. Local-first, dark only, and open source.

<p align="center">
  <img src="docs/screenshots/canvas.png" alt="The Sprawl canvas with sticky notes, checklists, due dates, a sketch, an image and links" width="100%" />
</p>

## What it does

- **Sticky notes anywhere.** Double-click the canvas to drop a note. A note can be one line or a full page, in one of six colors.
- **To-dos without the ceremony.** Any note can have a due date, a reminder and checklists. Ctrl+Enter marks it done.
- **A real editor.** Open a note for a block editor with a `/` menu, headings, lists, checklists, images, code and quotes. Link notes to each other with `[[`.
- **Drawings on the board.** Excalidraw sketches live on the canvas next to your notes.
- **Images, files and links.** Paste or drop them onto the canvas or into a note. Links show the page's title, image and icon, as cards on the canvas and as bookmarks in a note.
- **A list of everything.** One sortable, filterable list answers "what's due?" and "what's still open?".
- **A daily log.** Finished notes land in today's log with the time, and you can jot entries by hand.
- **Find anything.** Ctrl+K searches every note, drawing and log entry and runs every command.
- **Quick capture.** Ctrl+Shift+Space opens a small window from any app to save a note or a log line.
- **Reminders.** Windows notifications for notes due at a time, plus an optional morning summary.
- **Yours.** Everything lives in one folder on your disk. No account, no cloud. Daily backups, and export to plain markdown and `.excalidraw` files at any time.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/note.png" alt="A note open in the side panel with headings, a checklist and a bookmark" /></td>
    <td width="50%"><img src="docs/screenshots/sketch.png" alt="An Excalidraw sketch drawn right on the canvas" /></td>
  </tr>
  <tr>
    <td align="center">Open a note beside the canvas</td>
    <td align="center">Sketch right on the board</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/list.png" alt="The list view, grouped by due date" /></td>
    <td width="50%"><img src="docs/screenshots/log.png" alt="The daily log with entries and finished notes" /></td>
  </tr>
  <tr>
    <td align="center">Everything due, in one list</td>
    <td align="center">What you did today</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/palette.png" alt="The command palette over the canvas" /></td>
    <td width="50%"><img src="docs/screenshots/settings.png" alt="Settings: vault, background running and start at login" /></td>
  </tr>
  <tr>
    <td align="center">Search and commands with Ctrl+K</td>
    <td align="center">Backups, export, reminders and shortcuts in Settings</td>
  </tr>
</table>

## Install

Sprawl runs on **Windows 10 and 11 (x64)**.

1. Download `Sprawl-Setup-<version>.exe` from [Releases](https://github.com/Muh-Hasan/sprawl/releases). Until the first release is out, [build the installer yourself](#build-the-installer).
2. Run it. It installs for your user only, so it needs no admin rights, and adds Sprawl to the Start menu.
3. The installer isn't code-signed yet, so SmartScreen may say "Windows protected your PC". Choose **More info → Run anyway**.
4. On first launch, pick a folder for your vault (`Documents\Sprawl` by default).

Your vault is a plain folder: `sprawl.db` (SQLite), `attachments/` and `backups/`. Uninstalling Sprawl leaves it untouched.

## Run from source

You need:

- Windows 10/11 x64
- [Node.js](https://nodejs.org) 22.12 or newer
- npm 11 or newer (`npm i -g npm@11`). Older npm tries to compile better-sqlite3 instead of using its prebuilt binary.
- Git

```sh
git clone https://github.com/Muh-Hasan/sprawl.git
cd sprawl
npm install
npm run dev
```

`npm run dev` starts the app with hot reload. It shares settings and the vault with an installed Sprawl. To keep your real notes out of it, point it at a test vault for that run (PowerShell):

```powershell
$env:SPRAWL_VAULT = "$env:TEMP\sprawl-dev"; npm run dev
```

### Build the installer

```sh
npm run dist
```

This writes `dist/Sprawl-Setup-<version>.exe`.

### Scripts

| Script              | What it does                                         |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | Start the app in development mode                    |
| `npm run build`     | Build main, preload and renderer into `out/`         |
| `npm run dist`      | Build the Windows installer into `dist/`             |
| `npm run typecheck` | TypeScript, strict                                   |
| `npm run lint`      | ESLint and Prettier check (`npm run format` to fix)  |
| `npm test`          | Unit tests (Vitest)                                  |
| `npm run test:e2e`  | Build, then end-to-end tests (Playwright + Electron) |
| `npm run check`     | Typecheck, lint, unit tests and e2e tests            |

## Contributing

Issues and pull requests are welcome. Before you open a pull request, make sure `npm run check` passes.

- **Branches** are named `<type>/<short-description>`, such as `fix/capture-focus-return`.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org), such as `feat(list): group due notes by day`. `npm install` sets up git hooks (Husky): ESLint and Prettier fix the staged files, and commitlint checks the message.
- **Pull requests** follow [the template](.github/pull_request_template.md). Add screenshots for UI changes.

The docs explain how Sprawl works and why:

- [`docs/PRODUCT.md`](docs/PRODUCT.md): what Sprawl does, its shortcuts, and what's out of scope
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): stack, data model, IPC and testing
- [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) and [`docs/UI_SPEC.md`](docs/UI_SPEC.md): how it looks
- [`docs/PHASES.md`](docs/PHASES.md) and [`docs/PROGRESS.md`](docs/PROGRESS.md): the build plan and log

## License

[MIT](LICENSE). The bundled fonts (Geist, Geist Mono and Sora) are under the [SIL Open Font License 1.1](https://openfontlicense.org).
