# Manual test checklist

Things automation can't cover (ARCHITECTURE §10.4). Windows only. Each phase that needs manual checks adds a section here. Tick the items on your own machine before the phase is merged, and run the whole list before each release.

<!-- Phase 12 adds the high-DPI section. -->

## Installer

Build it with `npm run dist`, then run `dist\Sprawl-Setup-<version>.exe`.

- [ ] **Install:** no admin prompt and no "who is this for" page; the folder page offers `%LOCALAPPDATA%\Programs\Sprawl`. The welcome and finish pages show the dark Sprawl sidebar. Finish with "Run Sprawl" ticked: Sprawl opens on your vault (or onboarding on a new machine).
- [ ] Start menu → Sprawl opens it, with the Sprawl icon in the taskbar. Pin it to the taskbar: the pinned icon and the running window are one button.
- [ ] Tick "Create a desktop shortcut" on a second install: the shortcut appears and opens Sprawl. Left unticked, none appears.
- [ ] Settings → **Send a test notification** from the installed app: the toast shows the Sprawl icon and name. Click a reminder toast: Sprawl opens at the note.
- [ ] Windows Settings → System → Notifications → turn Sprawl off: Sprawl's Settings shows "Windows is blocking Sprawl's notifications" (the per-app check only works in the installed app).
- [ ] Turn on "Start Sprawl when Windows starts", **reboot**: Sprawl is in the tray with no window shown. Turn it off again.
- [ ] **Upgrade:** bump `version` in `package.json`, `npm run dist`, and install over the running app: the installer asks to close Sprawl, keeps the shortcuts, and the vault and settings are unchanged.
- [ ] **Uninstall** from Windows Settings → Apps: the app folder, the Start-menu and desktop shortcuts are gone; `Documents\Sprawl` (the vault) and `%APPDATA%\Sprawl` are still there. Reinstalling opens the same vault.

## Phase 11 — export, backup and settings

Run from `npm run dev`.

- [ ] Settings → Backup and export → Export…, pick a folder: the button reads "Exporting…", then "Exported your notes" with Show folder. Open `export-YYYY-MM-DD` in VS Code and preview a few notes (Ctrl+Shift+V): titles, checklists, images and `[[links]]` read well, and the front matter is plain. Open a `.excalidraw` on excalidraw.com: it's the same drawing.
- [ ] In a note's panel, ⋯ → Export as markdown, save it: Show in folder selects the `.md`, and its images sit in `<name>-files/` beside it.
- [ ] Back up now (Settings and Ctrl+K "Back up now"): "Saved backup", Show in folder selects `backups/sprawl-<today>.zip`, which opens in Explorer with `sprawl.db` and `attachments/` inside. Turn Daily backup off and on: today's zip is made again if it was missing.
- [ ] Turn Snap to grid off: a dragged card lands between the dots. Turn it back on: cards line up on the 8px grid again.
- [ ] Quit Sprawl, hold the vault's `sprawl.db` from PowerShell (`$f = [IO.File]::Open("$HOME\Documents\Sprawl\sprawl.db", 'Open', 'ReadWrite', 'None')`), and start it: the recovery screen says another program is using it. Open backup folder shows `backups/`. Run `$f.Close()`, then Choose another vault and pick the same folder: it opens.

## Phase 10 — search and shortcuts

Run from `npm run dev`.

- [ ] Press Ctrl+K and type a word from a note's body, a drawing's text and a log entry: each shows in its group with the word marked. Enter on the note glides the canvas to its card; the drawing opens; the log entry's day opens with the row highlighted.
- [ ] Press Ctrl+N in Canvas, List, Daily log and Settings: a new note each time, ready to type in. Hover List's New note and New drawing: the tooltips name Ctrl N and Ctrl Shift D.
- [ ] Press `?` and try a few rows of the sheet. Type `?`, V or Delete in a note, the List filter and the log composer: they're just text.

## Phase 9 — linking

Run from `npm run dev`.

- [ ] In a note's panel, type `[[` and a few letters: the picker follows the caret, ↑/↓ move through it, Enter makes a pill, and Esc leaves `[[` as typed. Link a note and a drawing.
- [ ] Click each pill: the note opens in the panel; the drawing opens in its editor on the canvas. Do the same from the List.
- [ ] Open the linked note: "Linked from" lists the first one with the line around the link. Rename the linked note on its card: the pill shows the new title. Delete its card: the pill reads "Deleted note", struck through; Undo brings it back.

## Phase 8 — drawings on the canvas

Run from `npm run dev`, and once from `npm run build` (the dev Excalidraw bundle and React's StrictMode are much slower than the built app).

- [ ] Press **D** (and click the toolbar's Drawing): the editor opens at once and smoothly, with no loading screen or flash. Sketch with a **real mouse**, and with a **pen or touchscreen** if you have one: strokes follow the pointer with no lag, and pen pressure works.
- [ ] In the editor, pan with the **mouse wheel**, **Space and drag** and a **middle drag**, and zoom with **Ctrl+wheel** and a **touchpad pinch**: the drawing moves, and the canvas is where you left it after Done.
- [ ] The editor covers the whole canvas, top bar included: no dots or cards show through. Collapse and expand the sidebar (its button and Ctrl+\): the drawing stays open and the editor follows.
- [ ] Try Excalidraw's tool bar (bottom middle) and properties panel (colors, fill, stroke, sloppiness, fonts): they look like the canvas's toolbar and panels, and the card's thumbnail matches what you drew. Press **Done**: the card fits what you drew. Double-click it: the same scene opens.
- [ ] Open the Network panel (Ctrl+Shift+I) and open a drawing: no requests leave the app.
- [ ] Rename a drawing by clicking its title in the editor (Esc cancels without closing it) and with Rename in its card's right-click menu; Enter on a selected drawing card opens it. Right-click inside the editor: Excalidraw's menu looks like Sprawl's.
- [ ] List → Drawings: your drawings are there; rename one, duplicate it, place the copy and delete one (Undo brings it back).

## Phase 7 — attachments, images and links

Run from `npm run dev`.

- [ ] Drag a screenshot from **Explorer** onto the canvas: an image card appears where you dropped it, and the file is in the vault's `attachments/YYYY/MM/` folder. Drag the same file again: no second card or file, and the first card is selected.
- [ ] Drag the same screenshot into a note in the panel: an image block, and still one file on disk.
- [ ] Press **Win+Shift+S**, take a snip, click the canvas and press Ctrl+V: an image card.
- [ ] In your browser, copy a page's address, click the canvas and press Ctrl+V: a link card. Drag a link from the browser onto the canvas: another one, where you dropped it.
- [ ] **Ctrl+click** a link card, and click its open button on hover: the page opens in your default browser, and Sprawl stays as it was.
- [ ] Move an image's file out of the vault, then reload (Ctrl+R): "File missing". Locate… with the file: the image is back.

## Phase 6 — quick capture, notifications, tray

Run from `npm run dev` unless an item says otherwise. `npm run dev` registers the dev build as the `sprawl://` handler so toasts can be clicked (set `SPRAWL_NO_PROTOCOL=1` to skip that).

### Quick capture

- [ ] With Sprawl's window open but behind a browser, press **Ctrl+Shift+Space** in the browser: the capture window opens near the top of that monitor, focused, in under a blink.
- [ ] Same from **Explorer**, and from a **fullscreen** app (a fullscreen video or game): the window shows on top.
- [ ] Type `Pay rent !fri 10:00`: `!fri 10:00` gets a grey highlight and the chip reads "Due Fri · 10:00". Enter: "Saved to canvas" flashes, the window hides, and **focus goes back to the browser** (you can keep typing there). The Sprawl main window does **not** come forward.
- [ ] Esc on an empty capture, and clicking outside it, also hide it with focus back in the other app.
- [ ] Tab switches to Log; `Called the bank` + Enter: "Logged", and it's in today's log.
- [ ] With the main window minimized or in the tray, capture still works, and the note is on the canvas when you open Sprawl.
- [ ] Settings → Quick capture → Change: press **Ctrl+Alt+N**; it saves, and Ctrl+Alt+N now opens capture (Ctrl+Shift+Space no longer does). Then try a combo another app holds (for example one bound in PowerToys, or a second copy of a hotkey tool): "Already used by another app", and the old shortcut still works.
- [ ] While recording a new shortcut, pressing the current one doesn't open the capture window.

### Notifications

- [ ] Settings → **Send a test notification**: a real toast with the Sprawl icon and name.
- [ ] Give a note a due time 2 minutes ahead with Remind me "At due time": the toast arrives within a minute of the time, reading "Due today at HH:mm". **Click it with the window open**: Sprawl comes forward with the note in the panel.
- [ ] Same with the window **closed to the tray**: clicking the toast opens Sprawl at the note.
- [ ] Let a reminder go to **Action Center**, quit Sprawl from the tray, start it again, then click the old toast in Action Center: the right note opens.
- [ ] Windows Settings → System → Notifications → turn Sprawl off: Settings in Sprawl shows "Windows is blocking Sprawl's notifications" (refreshes when the window gets focus); "Open Windows settings" opens that page. Turn it back on: the warning goes.
- [ ] Turn on Do not disturb / Focus: a reminder is held by Windows, and Sprawl shows no error.
- [ ] Tray → **Pause notifications for 1 hour**: a reminder in that hour doesn't pop up; the menu now says "Resume notifications"; Resume (or the hour passing) brings the held reminder.
- [ ] Morning summary on, time set a minute or two ahead, with something due today: one quiet toast "Today in Sprawl · 1 due today"; clicking it opens the List view on the Due tab.

### Sleep and the tray

- [ ] Set a reminder 3 minutes ahead, **sleep** the PC, wake it after the time: the reminder shows within a minute of waking (or, if more than one was missed, one "While you were away" toast).
- [ ] Close the window with the X: Sprawl stays in the tray (tooltip "Sprawl", or "Sprawl · 2 overdue"), and a reminder still arrives. Clicking the tray icon opens the window. Tray → Quit Sprawl quits.
- [ ] Settings → System → turn off "Keep Sprawl running in the background", close the window: Sprawl quits (no tray icon left).
- [ ] Turn on "Start Sprawl when Windows starts", **reboot**: Sprawl is in the tray with no window shown, and quick capture works. (In dev the login item starts the last `npm run build`, so build first; turn the setting off again afterwards. The installed app is checked again in phase 12.)
