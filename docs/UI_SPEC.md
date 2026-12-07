# Sprawl — UI Spec

Exact layout and anatomy for every screen. Behavior lives in `PRODUCT.md`, and tokens and colors in `DESIGN_SYSTEM.md`. Measurements are in CSS px at 100% zoom. Icon names are `@tabler/icons-react` components (DESIGN_SYSTEM §5).

---

## 1. Window

- **Minimum size** 960×600, default 1440×900. The window size and position are remembered.
- **Windows (v1 target):** `titleBarStyle: 'hidden'` with `titleBarOverlay: { color: '#09090B', symbolColor: '#A1A1AA', height: 44 }`. This gives native minimize, maximize and close buttons at the top right, drawn on our dark color.
  - The top 44px of the app is a drag region (`-webkit-app-region: drag`), and every button inside it is `no-drag`.
  - Keep **140px clear on the right of the top 44px of the window** for the overlay buttons. That band is always the window's right edge, whatever is there: the top bar or a full-page note's header (§5). The floating side panel starts 52px down, below it. No clickable element goes in it. Use `pr-caption` for it, never a fixed 140px (see the text size below).
  - **Text size** (Small / Default / Large / Larger, DESIGN_SYSTEM §3) zooms the page, but not the caption buttons. So the overlay's height follows the zoomed top bar (44px × the zoom factor), and `pr-caption` is `140px / --app-zoom`, which stays 140 real pixels at every size.
  - Windows 11 rounds the window corners and adds the snap-layouts flyout on the maximize button automatically. Don't fight either.
- (Unofficial macOS: `hiddenInset` with traffic lights at `{ x: 16, y: 14 }`.)
- **Background** is `--background` on the BrowserWindow as well (`backgroundColor: '#09090B'`), so there's no white flash.

```
┌──────────┬───────────────────────────────────────────────────────────────┐
│ Sidebar  │  top bar (44px, drag)                                         │
│ (248px,  ├───────────────────────────────────────────────────────────────┤
│  60px    │                                     ╭──────────────────────╮  │
│  when    │   main view (canvas / list / log)   │ Note panel (floating │  │
│ collapsed│   (full width under the panel; its  │  440px, resizable,   │  │
│  )       │    controls center on what's left)  │  12px inset)         │  │
│          │                                     ╰──────────────────────╯  │
└──────────┴───────────────────────────────────────────────────────────────┘
```

---

## 2. Sidebar (left, 248px; 60px collapsed)

Artboards: `Sidebar`, `Main` (open and collapsed). `--surface` background with a 1px `--border` right edge. Ctrl+\ or its toggle button collapses it to an icon rail and opens it again; the choice is the `sidebarCollapsed` machine setting, so it survives a relaunch. The shell waits for that setting before it lays out, so the canvas never starts at the wrong width. testid `sidebar`, with `data-collapsed`.

**Open (248px)**, top to bottom:
- **Header** (52px, a drag region): `sprawl-mark-light` at 22px, "Sprawl" in `--font-brand` 16px 600 (-0.01em), and on the right the toggle: a 32px ghost icon button with `IconLayoutSidebar`, tooltip "Collapse sidebar" with `Ctrl+\` (testid `sidebar-toggle`, `no-drag`). 16px left and 12px right padding, 10px gaps.
- **Actions** (12px side padding, 4px above, 8px apart), both 38px tall with a 10px radius:
  - **New note** (primary, 600): `IconPlus` 18px, the label, and "Ctrl N" in Geist Mono 12px on the right at 60% of the button text. It does what the palette's New note does (§8). testid `sidebar-new-note`.
  - **Search**: `--background` with a `--border` hairline, `--muted-foreground` text: `IconSearch` 18px, "Search…" (12px left and 10px right padding, 8px gaps) and a `Ctrl K` kbd. It opens the palette (§8). testid `sidebar-search`.
- **Views** (8px side padding, 16px above, 2px apart): Canvas, List and Daily log. Each row is 36px, radius 8, 12px gap: the icon at 19px, the label (`text-sm` 500), and its shortcut on the right ("Ctrl 1", in Geist Mono `text-kbd`, `--subtle-foreground`). testids `sidebar-canvas`, `sidebar-list`, `sidebar-log`.
  - **Rest:** `--muted-foreground`. **Hover:** the ghost hover and `--foreground`. **Active:** `--muted` background and `--foreground`, with `aria-current="page"`.
  - **List badge:** while anything is overdue, a 20px pill takes the shortcut's place: the count in `text-2xs` 600, `--due-overdue` on `--due-overdue-bg`, "99+" past 99. testid `sidebar-list-badge`.
- **Pinned** (20px above): a "Pinned" heading in `text-2xs` 500 `--subtle-foreground` (12px side padding, 6px below), then every note pinned from a note menu (§4.10, §5, §5b), in the order they were pinned. Rows are 32px, radius 8: a 10px swatch (3px radius) in the note's bright hue, and the title in `text-sm` at 85% `--foreground`, truncated ("Untitled" muted when empty). A done note stays pinned, its title muted and struck through. A click opens the note in the panel and glides the canvas to its card, as the palette does. The open note's row is `--muted`. Hidden while nothing is pinned. testids `sidebar-pinned`, `sidebar-pinned-note` (with `data-note-id`). Drag to reorder isn't in v1.
- **Recent** (20px above, or 14px below Pinned): the same heading and rows for the five open notes edited last that aren't pinned, newest first. Hidden while there are none. testids `sidebar-recent`, `sidebar-recent-note` (with `data-note-id`). Both lists follow every saved edit, so a renamed or finished note updates straight away.
- The views, Pinned and Recent scroll together if the window is short.
- **Bottom** (a 1px `--border` above, 8px padding, 2px apart): Settings, a view row with "Ctrl ,", then **Help and shortcuts** (`IconHelpCircle`, the same row with "?" on the right), which opens the shortcuts sheet (§12). testids `sidebar-settings`, `sidebar-help`.

**Collapsed (60px)**, a centered column of 40px icon buttons (radius 10, 20px icons, 4px apart), each with a tooltip on the right naming it and its shortcut:
- The toggle (`IconLayoutSidebar`, "Expand sidebar" with `Ctrl+\`) in a 52px drag strip.
- New note (primary, `IconPlus`), then Search.
- A 24px × 1px `--border` divider, then Canvas, List and Daily log. Active is `--muted` with a `--foreground` icon. The List badge is a 16px pill at the icon's top right.
- Settings and Help and shortcuts at the bottom, 8px up and 4px apart. Pinned and Recent aren't shown, so pinning or unpinning there says so in a toast ("Pinned to the sidebar").

---

## 3. Top bar (44px, inside the main area)

A drag region with a 1px bottom border on every view **except the canvas**. On the canvas the top bar is transparent and has no border, so the canvas runs full-bleed and the floating toolbar sits over it. The toolbar and every button in the top bar are `no-drag`. Right-side content ends 140px from the window's right edge (§1). The sidebar's own 52px header sits beside it, not under it.

| View | Left (16px padding) | Right |
|---|---|---|
| Canvas | none | "Show done" toggle (ghost, `IconEye` when on / `IconEyeOff` when off, 28px, pressed state when on; testid `show-done-toggle`) |
| List | none (the view has its own header row, §5b) | none |
| Log | "Daily log" (`text-sm`, 500) | none |
| Settings | none (the page has its own "Settings" title, §9) | none |

---

## 4. Canvas

### 4.1 Surface
- `--background` background with a dot grid: `radial-gradient(circle, var(--canvas-dot) 1px, transparent 1.2px)`.
  - The grid spacing is `20px × zoom`. Below 50% zoom it doubles to 40px, and it keeps doubling each time the zoom halves after that (80px below 25%, and so on), so the dots are **never hidden** and stay at least 10px apart however far out you zoom.
  - The dots sit on the world grid (a dot on the origin), so when the spacing doubles every other dot stays in place.
  - `background-position` follows the pan.
- The cursor is `default`. It's `grab`/`grabbing` in Hand mode or while space is held, and `crosshair` for the Note and Link tools.
- The canvas element itself never scrolls (focus and find-in-page could scroll even an overflow-hidden box); any scroll is reset at once.

### 4.1a Empty canvas
When the canvas has no cards at all, a start screen floats in the middle of the view (`EmptyCanvas` artboard; testid `canvas-empty`). It fades and rises in (500ms, `--ease-out`).
- Centered on the uncovered canvas at 46% height, 640px wide.
- Three tilted sticky-note shapes (sand, sky, sage; 74×64, radius 10) above the title.
- "Your canvas is empty" in `text-title`, then "Double-click anywhere to add a sticky note, or start from one of these." in `text-base` muted.
- Three start tiles in a row (12px gap): `--surface` background, 1px border, radius 14, 16px padding. Each has a 36px icon square on a note color, a `text-base` 600 title and a `text-xs` muted line. On hover the border goes `--border-strong`, the background `--popover`, and the tile rises 2px.
  - **New sticky note** (sand, testid `start-new-note`): "Or press `N` and click where it goes". Makes a note in the middle of the view with its title focused.
  - **Paste a list** (sky, `start-paste`): "Copied text becomes a note, first line as the title". Reads the clipboard; with nothing to paste it shows the toast "Copy some text first, then paste it here".
  - **Open the welcome board** (lilac, `start-welcome-board`): "Sample notes that show everything in a minute". Places the welcome board (§10).
- Under the tiles, in `text-xs` subtle: "Capture from any app with `Ctrl Shift Space`", using the shortcut set in Settings and left out when quick capture has none. R13 adds "· All shortcuts `?`".
- Only the tiles take the pointer: double-clicking anywhere else, even on the title, still makes a note there. It disappears as soon as the canvas has a card, and comes back when the last one is deleted or undone.

### 4.2 Toolbar
- Bottom center, 20px from the bottom. `--popover` background with a 1px border, radius 16, 6px padding, 4px gap, `--shadow-toolbar`.
- It centers on the part of the canvas that isn't covered: `--canvas-inset-right` is the width of whatever floats over the right edge (the floating note panel, R8). The toolbar, the status pill (§4.3) and the zoom control (§4.4) share one bottom row that spans that part (`BottomControls`) and slides with its edge (340ms `--ease-glide`).
- **When the row is narrow**, the side pills give way so nothing runs under the toolbar (each keeps at least 12px from it): under 820px the status pill shows the date alone, under 680px the zoom control drops − and +, and under 570px both go and the toolbar stands alone. The default 440px panel in the default 1440px window leaves 740px, so the pill shows the date alone there.
- Six 44×44 tool buttons with 22px icons and an 11px radius: Select, Hand │ Sticky note, Drawing, Image, Link. There's a 1px × 24px divider after Hand.
- The **active tool** is filled white: `--primary` background with a `--primary-foreground` icon. The others are `--muted-foreground` and get a `--muted` background on hover.
- The Sticky note tool has an 8px dot (radius 3, a 2px `--popover` ring) at its bottom right in the color a new note gets (stone).
- **Image tool** (I, testid `tool-image`): opens the Windows file picker for images (several at once). The chosen images become image cards in the middle of the view, the first centered and the rest 40px down and right. It doesn't stay on: the tool stays Select.
- **Link tool** (L, testid `tool-link`): a click places a link card asking for its URL there (§4.8), then the tool goes back to Select. Esc with the tool on goes back to Select too.
- **Note tool:** a click places a default-size note there; a click-and-drag draws the note at the dragged size (snapped, within the note size limits), shown as a dashed card-shaped outline while dragging. Either way the title is focused and the tool goes back to Select.
- **Drawing tool** (D, testid `tool-drawing`): acts at once, like Image: it makes a drawing and its card (640×420, hidden, in the middle of the view) and the drawing editor opens right away (§4.6). There's nothing to click or drag out first, and the tool stays Select. The card snaps to what's drawn when drawing ends; one Ctrl+Z takes the drawing and its card away, and a drawing left empty goes away by itself.
- Each tooltip opens above the button and shows the label and its single-key shortcut.

### 4.3 Bottom-left status pill
- 16px from the edges, height 36, `--card` background with a border, radius 10, 0 14px padding, `text-xs`, muted. The border turns `--border-strong` on hover.
- Content: the date in `--foreground` 500, a `·`, then "3 done today" or "Nothing done yet" (done entries in today's log, refetched whenever a note is marked done or undone). Clicking it opens today's log. testid `status-pill`.
- In a narrow bottom row (§4.2) it shows the date alone, the count kept for screen readers, then hides.

### 4.4 Bottom-right zoom control
- The same pill (16px from the edges, height 36, radius 10): `−`, the percentage in mono `text-2xs` (48px wide, clicking resets it), `+`, a 1px × 18px divider, then Zoom to fit (Shift+1). The buttons are 32×30 with 16px icons, each with a tooltip above it. In a narrow bottom row (§4.2) it keeps the percentage and Zoom to fit, then hides.

### 4.5 Note card
```
┌──────────────────────────────┐  w default 240 (min 160, max 480)
│ Homepage redo                │  h auto by content (min 64, max 320), unless resized
│ Hero needs a shorter line.   │
│ Show 3 featured projects…    │
│ ┌──────┐ ┌──────┐ ┌──────┐   │
│ │ 3/5  │ │🔗 2  │ │Fri   │   │
│ └──────┘ └──────┘ └──────┘   │
└──────────────────────────────┘
```
- **Box:** note `bg`, 1px note `border`, radius 12, padding 14px 16px, `--shadow-card`.
- **Height:** the stored `h` is a floor. The card grows with its content up to the 320 max, and a resize sets the floor (so it can be made taller than its content, not shorter).
- **New card:** fades in (DESIGN_SYSTEM §6). If it's off screen or the view is below 100%, the view glides to it (240ms), zooming in to 100% around it.
- **Title:** `text-card-title` (15/21, 600) in note `text`, max 2 lines with an ellipsis. An empty title shows "Untitled" in note `text` at 60% opacity (subtle text is too low-contrast on note colors; DESIGN_SYSTEM §2.3).
- **Preview:** `text-xs` at note `text` with 75% opacity, a 6px gap after the title, max 4 lines with a fade-out ellipsis. It's hidden if the body is empty.
- **Chips row:** 12px top margin, 6px gap, wraps.
  - Chips are 22px tall, radius 6, padding 0 7px, `text-2xs` 500, with a 13px icon and 5px gap. The background is `--note-chip` (`rgb(255 255 255 / .08)`) in note `text` color.
  - **Checklist chip:** `IconChecklist` plus "3/5", shown only if the checklist total is above 0.
  - **Links chip:** `IconLink` plus the count.
  - **Attachments chip:** `IconPaperclip` plus the count.
  - **Due chip:** `IconCalendarDue` plus a label ("Today", "Tomorrow", "Fri" or "12 Dec"), styled by state: overdue is `--due-overdue` text on `--due-overdue-bg`, soon (today or tomorrow) is the stronger `--due-soon` white on `--due-soon-bg` (`rgb(250 250 250 / .14)`), and later is `--due-later` on `--due-later-bg`.
- **Hover:** the card lifts 2px with `--shadow-lift` and its border goes one step up (180ms ease-out). The card has no buttons of its own: Open and Mark done are in the selection toolbar (§4.9), so the title uses the card's full width.
- **Done:** the card fades to 0 and shrinks to 0.96 over 180ms (ease-in), then hides. With "Show done" on, a done card stays at 50% opacity with its title struck through, and the selection toolbar's Mark not done undoes it.
- **Dragging:** lifted like hover (2px up, `--shadow-lift`), plus scale 1.02 and 95% opacity.
- **Below 40% zoom:** the card shows only the title at 13px, with the chips and preview hidden.
- **Editing the title on the card:** double-clicking the title text (not the card) edits it inline: a textarea that grows with the text, with the old title selected. Enter saves (one `notes.update`) and moves on to writing the body; clicking away saves; Esc puts the old title back.
- **Writing in the card:** double-clicking anywhere else on the card replaces the preview with the note editor's quick `card` variant, styled exactly like the preview (`text-xs`, 18px line height, the note's text color at 70%, no gap between lines). Plain text: no markdown shortcuts except `[] ` (an 11px checkbox in the text color), no `/` menu, no toolbar, no drag handle, and pasted markdown stays text. A heading made in the panel shows as bold card-size text. The card grows with the text to its 320 max and then scrolls (the wheel scrolls the text, not the canvas, until it reaches the end). Esc or focus going elsewhere ends it, and the preview comes back. An open panel stays open and follows the typing live.

### 4.6 Drawing card and the drawing editor
Built to the `Main` mockup (the card). The editor is Excalidraw's own UI, themed (you chose it over the `DrawInPlace` mockup's compact tool bar).

**Card** (testid `drawing-card`)
- Its size comes from its drawing: when drawing ends, the card snaps to what's drawn (below). It starts at 640×420 (`DRAWING_CARD`), and it has no resize handles. `--card` background with a 1px `--border`, radius 12, 6px padding. It selects, moves, lifts on hover and pops in like a note card; there's no selection toolbar.
- **Thumbnail** (`drawing-card-thumb`): fills the card above the footer on an `--inset` background, radius 8, at the size it was drawn (in Excalidraw's dark mode, as the editor shows it): `object-fit: scale-down` for a thumbnail under the 480px cap (a small sketch in a minimum-size card stays small, centered), `contain` for one at the cap (scaled down; its card fits it along its longest side). Its source is `sprawl-file://thumb/<drawingId>?v=<updated_at>` (ARCHITECTURE §3). Before anything is drawn, a 24px `IconScribble` in subtle sits in its middle.
- **Footer:** 34px tall, 8px side padding: `IconScribble` 15px in muted, the title (`drawing-card-title`) in 13px 500 with an ellipsis ("Untitled drawing" until it's renamed), and "Double-click to draw" in `text-xs` subtle at the right. Below 40% zoom the hint and the shadow go.
- Double-clicking anywhere on it opens it in the drawing editor.

**Drawing editor** (testid `drawing-editor`)
- Opens at once (the Drawing tool, D, Ctrl+Shift+D, "New drawing here", the palette, a double-click on a card, a List tile) as an empty canvas of its own: opaque `--background`, filling the whole canvas, top bar included, to the left edge of a note panel floating over the right side. Nothing of the board shows through. It follows the canvas as the sidebar collapses or expands (the sidebar's toggle and Ctrl+\ leave the drawing open). It scales in from 98.5% and fades in over 160ms (`animate-drawing-open`). Excalidraw is preloaded once the canvas is idle, a new drawing opens without waiting for main, and Excalidraw's own loading screen is hidden: the scene fades in as soon as it's up.
- **Top bar** (`DrawingHeader`): Sprawl's 44px top bar, solid with its bottom border, over the canvas's own. On the left, `IconScribble` 16px in muted and the drawing's title (`drawing-editor-title`, "Untitled drawing" until it's renamed): a button with a `--muted` hover, radius 6. A click renames it in place (`drawing-editor-title-input`, 256px on `--muted`): Enter, Done or a click away saves, Esc cancels (and leaves the drawing open), a blank title goes back to "Untitled drawing". Enter and Esc give the keys back to the scene. On the right, clear of the window buttons, **Done** (`drawing-done`): white, 30px tall, radius 8, 13px 500. It's the window's drag region, like every top bar. There's no full screen: the editor already is the canvas.
- **Excalidraw's tools, laid out like the canvas's:** its tool bar at the bottom middle where the canvas toolbar sits (hand, select, rectangle, diamond, ellipse, arrow, line, pen, text, eraser; the image tool is off), the properties panel on the left for the tool or selection (stroke and background colors, fill, stroke width and style, sloppiness, edges, fonts, opacity, layers), and undo/redo and zoom as two pills at the bottom right, where the canvas's zoom pill sits. Its right-click menu (paste, copy as PNG or SVG, select all, grid, snapping, layers and the rest) stays, styled as Sprawl's menus. Its hand-drawn defaults (Excalifont, sloppiness) and its dark mode, which inverts the scene's colors as excalidraw.com does. Its main menu, library, help, hints, lock, extra tools (frames, web embeds, laser) and AI tools are hidden. A new drawing starts with the pen, an existing one with Select, centered.
- **Its own view:** the wheel, pinch, hand tool and zoom buttons pan and zoom the drawing, not the board behind it. The canvas toolbar, zoom control and status pill fade out while drawing.
- **Sprawl's theme on Excalidraw** (`drawing.css`): the tool bar as the canvas toolbar (`--popover`, a 1px `--border`, radius 16, 6px padding, `--shadow-toolbar`, 44px buttons with an 11px radius, icons in muted and white for the active tool, no key numbers); the properties panel on the same surface with muted 500 section labels and a monochrome opacity slider; the undo and zoom pills as the canvas's zoom pill (36px, `--card`, a 1px `--border`, radius 10, the percentage in Geist Mono); its right-click menu as Sprawl's (`--popover`, radius 12, 6px padding, `--shadow-popover`, 34px items at 14px with an 8px radius and `--accent` on hover, the keys in Geist Mono 11px, `--border` dividers); Geist for its UI. The scene's colors are the user's own, from Excalidraw's palette.
- **Ending:** Done, Esc (unless Excalidraw is using it: text being typed, a line being drawn, one of its menus, popups or dialogs open) or a press anywhere outside the editor (the sidebar, except its collapse toggle, or a note panel). The last save goes in, the editor fades out (150ms), and the card fits the drawing: its thumbnail area is what's drawn plus 16px on each side, never smaller than 200×140 for the whole card. A drawing just made stays centered where it started, and fitting it is part of the step that made it (one Ctrl+Z takes it away); one opened again keeps its top-left corner, and fitting it is an undo step of its own. Nothing drawn: a drawing just made goes away again, card, drawing and undo step, so opening one and closing it leaves no trace; one opened again stays as it was. Done and Esc leave the card selected.
- **Saving:** a second after the last change (ARCHITECTURE §6), and at once when drawing ends.

### 4.7 Image card
- Uses the natural aspect ratio, with a default longest side of 320. Radius 10 with overflow hidden, a 1px `--border` and no padding, on `--inset` while it loads. The image covers the card. testid `image-card` (`image-card-img`).
- Made by dropping or pasting images on the canvas, or with the Image tool. A drop lands centered on the drop point, a paste under the pointer (or in the middle of the view). An image that's already on the canvas isn't added again: its card is selected and the view glides to it, with the toast "That image is already on the canvas".
- On hover, a bottom gradient bar (`linear-gradient(transparent, rgb(0 0 0 / .7))`) shows the file name in `text-2xs` (`image-card-name`). Below 40% zoom there's no bar and no shadow.
- It selects, moves, lifts on hover and pops in like a note card. The corner handles resize it **keeping its aspect ratio** (each side 48–2,000; snapping puts the dragged corner's x on the grid). There's no selection toolbar; the context menu has Bring to front, Send to back and Delete (no Duplicate: an image has one card).
- Double-clicking opens a lightbox (a fullscreen overlay with `rgb(0 0 0 / .9)` background and the image fit to the window with 40px to spare; Esc or a click closes it). testids `image-lightbox`, `image-lightbox-img`.
- **File missing** (`image-missing`, PRODUCT §5): when the image can't be loaded (its file left the vault), the card shows `--card` with a 24px `IconPhotoOff` in muted, "File missing" in `text-sm` 500, the file name in `text-2xs` subtle, and two small buttons: **Locate…** (secondary, `image-locate`) opens the Windows file picker and copies the chosen file back into the vault, and the image shows again; **Remove** (ghost, `image-remove`) deletes the card, with "Deleted · Undo".
- Dropping or pasting any other file on the canvas makes a note titled with the file name whose body is a file block for it (its card shows the attachments chip). A file pasted while writing in a card goes to the canvas the same way.

### 4.8 Link card
Artboard: `Main`.
- **Compact** (no preview image): 260×60. `--card` background, a 1px `--border`, radius 12, padding 0 12px, a 10px gap, `--shadow-card`. testid `link-card`.
- **Left:** a 28×28 square (radius 7) in `--muted` with the page's icon (16px), or the domain's first letter (`text-xs` 600, `--foreground`) while there's none or it doesn't load. testid `link-card-letter`.
- **Middle:** the label (`text-xs` 500, one line with an ellipsis, `link-card-label`) over the domain (`text-2xs` 400, subtle, `link-card-domain`; a mailto shows its address). Until it's given a label, the label is the page's title (from its preview), else the address without its scheme, `www.` or a trailing slash ("github.com/sprawl").
- **Preview** (ARCHITECTURE §2): the page is asked for its title, description, image and icon the first time the card shows (http and https only). When it has an image the card becomes **rich** (`data-rich`): 260 wide like the compact card, the image (136 tall, covering its box centered, `link-card-image`; cropped by the box, not `object-fit: cover`, which Chromium draws jagged when it crops a big image) on top, then, padded 10px 12px, the label, the description (`text-2xs` 400, muted, two lines at most, `link-card-description`) and a row with the 16px icon square (radius 4) and the domain; 232 tall with a description, 198 without. The open button sits 6px from the bottom right. The size follows the page, not the user, so it's no undo step. An image that doesn't load (offline) leaves the card its size, with a 40px icon square in its place (`link-card-image-fallback`). A page that can't be reached keeps the compact card.
- **Right, on hover:** a 28px ghost `IconExternalLink` button (tooltip "Open link" with Ctrl Click, `link-card-open`).
- A click selects it, and **Ctrl+click** or the open button opens the URL in the browser (`app.openExternal`: http, https and mailto only). It selects, moves, lifts on hover and pops in like a note card. It isn't resized, and has no selection toolbar.
- **Editing the label:** a double-click (or the menu's Edit label) turns the label into a field with the address as its placeholder (`link-card-label-input`). Enter or clicking away saves it (one undoable `canvas.apply`), Esc keeps the old one, and an empty label goes back to the address.
- **Made by:** pasting a link on the canvas (one http, https or mailto URL, or a `www.` address; any other text is still a note), under the pointer or in the middle of the view and fanning out 40px from a card already there; dropping a link dragged from a browser (`text/uri-list`), centered on the drop point; or the Link tool.
- **Link tool** (L, `tool-link`): a click places a draft card centered on the click (`link-draft`) with a "Paste a URL" field (`link-draft-input`) and the hint "Enter to add" (`link-draft-hint`); the letter square follows what's typed. Enter makes the card (a bare "github.com/x" gets https://). Something Sprawl can't open turns the border `--destructive` with the hint "Only http, https and mailto links", and the draft stays for fixing. Esc, or clicking away without a usable URL, drops it. Nothing is stored until there's a URL, and the tool goes back to Select after one click.
- **Below 40% zoom:** no shadow or open button; a compact card drops its domain too.

### 4.9 Selection and marquee
- Selection follows DESIGN_SYSTEM §8: a 1.5px white outline 3.5px outside the card. A click selects, Shift+click toggles, a click on empty space clears; resize handles show at the outline's four corners on a single selected card.
- **Marquee:** a 1px `--muted-foreground` dashed outline with a `--marquee-fill` (`rgb(250 250 250 / .04)`) fill. It selects every card it touches (Shift+drag adds to the selection).
- **Selection toolbar:** over selected notes, FigJam-style (DESIGN_SYSTEM §8), centered 14px above the selection (below it when there's no room above), its center kept 250px inside the canvas left uncovered by an open side panel. Every button has a tooltip with its name and shortcut:
  - The six color swatches (20px, the card color in a ring of the bright hue); the current color has a white ring.
  - A divider, then **Open** (`IconArrowsDiagonal`, one note only; Enter) and **Mark done** (`IconCheck`, every selected note; Ctrl+Enter). When they're all done (only with "Show done") it reads **Mark not done** and shows pressed.
  - A divider, then **Duplicate** (Ctrl+D) and **Delete** (Del). Bring to front and Send to back stay in the context menu and on Ctrl+] / Ctrl+[.
  - **Several notes** (`MenusToasts`): an "N selected" count (`text-xs` muted, testid `selection-count`) and a divider come first, Open drops out, and the actions turn into 32px ghost text buttons at `text-xs`: **Done** (**Not done** when they're all done), **Duplicate** and **Delete** (in `--destructive`), with no divider between them. Their tooltips still name the action and its key.
  - A click doesn't take focus (mousedown is cancelled on the toolbar), so keys keep going to the canvas; Tab still reaches the buttons.
  - testids `selection-toolbar`, `selection-count`, `selection-color-<color>`, `selection-open`, `selection-done`, `selection-duplicate`, `selection-delete`.

### 4.10 Context menu
Artboard: `MenusToasts`. 260px wide, in the shared menu style (DESIGN_SYSTEM §7). Every item has a 16px Tabler icon on the left and, where it has one, its shortcut on the right with spaces between the keys ("Ctrl Enter") in Geist Mono `text-kbd` `--subtle-foreground`.

Items in order: Open (`IconArrowsDiagonal`, Enter) · Mark done (`IconCheck`, Ctrl Enter) · Due date… (`IconCalendar`) · Pin to sidebar (`IconPin`; Unpin from sidebar with `IconPinnedOff`) · Color (`IconPalette`; a label, not an item) with the six swatches inline under it: 18px circles in 26px items, indented to the labels, the selection's own color ringed in `--foreground` · ─ · Duplicate (`IconCopy`, Ctrl D) · Bring to front (`IconArrowUp`, Ctrl ]) · Send to back (`IconArrowDown`, Ctrl [) · ─ · Delete (`IconTrash`, Del, destructive text and icon). testids `menu-open`, `menu-done`, `menu-due`, `menu-pin`, `menu-color` (the label), `menu-color-<color>`, `menu-duplicate`, `menu-front`, `menu-back`, `menu-delete`.
- A single link card's menu starts with **Open link** (`IconExternalLink`, "Ctrl Click") and **Edit label** (`IconPencil`) and a divider (testids `menu-open-link`, `menu-edit-label`).
- A single drawing card's menu starts with **Open drawing** (`IconScribble`, Enter; it opens the drawing editor) and **Rename** (`IconCursorText`; the footer's title becomes an input in place, `drawing-card-rename-input`: Enter or a click away saves, Esc cancels) and a divider (testids `menu-open-drawing`, `menu-rename`).
- Note-only items (Mark done, Color, Due date…, Pin, Duplicate) are hidden for other card kinds; Open, Due date… and Pin only show for a single note (testid `menu-pin`). With a multi-selection, the menu applies to every selected item. Right-clicking an unselected card selects just that card first.
- Items appear in the phase that makes them work: phase 3 has Color, Duplicate, Bring to front, Send to back and Delete; Open and Due date… come in phase 4, Mark done in phase 5, New drawing here in phase 8. The selection toolbar repeats the quick actions; the menu stays as the full list.
- **Mark done** applies to every selected note and reads **Mark not done** when they're all done (only possible with "Show done" on). Ctrl+Enter on the canvas does the same. Marking done shows "Marked done · Undo".
- On empty canvas: New note here (`IconPlus`) · New drawing here (`IconScribble`, Ctrl Shift D; it starts drawing there) · Paste (`IconClipboard`, Ctrl V) · ─ · Zoom to fit (`IconArrowsMaximize`, Shift 1). testids `menu-new-note`, `menu-new-drawing`, `menu-paste`, `menu-fit`.

---

## 5. Note panel (right)

- **Side mode** floats over the right of the main area: 52px from the top (under the 44px top bar), 12px from the right and the bottom. `--card` background, a 1px `--border`, radius 16, `--shadow-panel`, and it clips its content. It slides in 16px and fades over 240ms `--ease-out`. The view underneath keeps its full width.
- Default **440px** wide, resizable from 320 to 720px from its left edge: a 6px hit area (`note-panel-handle`, a vertical separator) that shows a 2px `--border-strong` line on hover or while dragging; with focus, ← and → move it 16px. The width is saved (`panelWidth`) once a drag ends, never on each move, and stays in px when the window resizes (a window too narrow for it squeezes it to 12px from each side).
- While it's open, the frame sets **`--canvas-inset-right`** to the width it covers (its width plus the 12px gap). The canvas toolbar, the zoom control and the empty state center on what's left (§4.2), the List and Log columns pad by it (their scrollbars stay visible), and the canvas camera centers cards, fits and places new notes in the part that shows.
- **Full-page mode** covers the main area (everything but the sidebar) on `--surface`, with no border or radius. The content is a centered 720px column (40px side padding, 48px top, 80px bottom) and the title is `text-page-title` (36/44).
- **Esc** steps back one level: full page → side panel → closed (PRODUCT §3.2). Esc inside the editor first leaves any open BlockNote menu.

**Anatomy** (side padding 32px, 28px above the title):
1. **Header** (52px, 1px bottom border, 18px left and 10px right padding):
   - **Left:** the color swatch (12px square, radius 4, in a 24px button that opens the color popover) and the breadcrumb in `text-xs`: where the note lives in subtle ("Canvas", or "Not on canvas" for list-only notes), a `--border-strong` "/", then the title at 80% `--foreground` ("Untitled" when empty), truncated.
   - **Right:** **Mark done** (a ghost sm button with `IconCheck` and the label in `text-xs` 500, tooltip "Mark done · Ctrl ↵"), then 32px ghost icon buttons: `IconArrowsDiagonal` (full page, or `IconArrowsDiagonalMinimize2` to go back), `IconDots` (Pin to sidebar or Unpin from sidebar with `IconPin` / `IconPinnedOff`, Duplicate, Export as markdown, Delete; testid `note-panel-pin`) and `IconX` (close, side mode only).
   - When done, Mark done is replaced by "Done · 18:30" in `text-xs` muted with an **Undo** ghost button.
   - On the full page the header spans the window's top: it's the drag region, its buttons are `no-drag`, it pads 20px left and `pr-caption` + 16px right, and it has no close button (Esc goes back).
2. **Title:** a borderless textarea that grows, using `text-title` (`text-page-title` on the full page). The placeholder is "Untitled" in subtle text.
3. **Meta rows**, under the title (16px above, 20px on the full page; 6px between rows), then a 1px divider with 20px above and below it (28px below on the full page). Each row has a 96px label column (110px on the full page) with a 16px icon and the label in subtle `text-sm`, then the value; rows are at least 32px:
   - **Due:** "Add due date", or the date as a 28px chip with radius 8 in `text-sm` ("Fri 28 Nov · 15:00"). Clicking either opens the **DuePicker** popover (300px):
     - Left column: quick picks as ghost buttons (Today, Tomorrow, Next week (next Monday), Clear). Right: the Calendar (weeks start on Monday).
     - Below, separated by a 1px border: a **Time** row ("Add time" ghost button, which turns into an `HH:mm` input with 15-minute steps and arrow-key nudging, plus a clear button) and a **Remind me** row (shadcn `Select`: None, At due time, 15 min before, 1 hour before, Morning of (9:00), 1 day before). The options that need a time are disabled until a time is set, with "· Add a time first" after their label (a disabled select item takes no pointer events, so it can't show a tooltip). The time is typed (9, 930, 9:30…) or stepped by 15 minutes with ↑/↓, and saved on Enter or on leaving the field. Clearing the time while one of them is selected resets Remind me to None.
   - **Remind** (shown only when a reminder is set): `IconBell` with "Reminds you Fri 14:45", or "Reminded" in subtle text after it fires.
   - **Links:** each link is a 32px row showing the page's icon (12px) in a 16px square, or the domain letter (`note-link-icon`), the label (else the page's title from its preview, else the URL) with an ellipsis, and hover actions (edit, remove); rows drag to reorder. Below them is an "Add link" ghost button; clicking it turns into an input with the placeholder "Paste a URL".
   - **Color:** six 16px swatch circles with an 8px gap. The selected one gets a 2px `--foreground` ring with a 2px offset.
4. **Editor:** BlockNote (styling in §5.1).
5. **Linked from:** under the body, only when other notes link to this one (`notes.backlinks`): 56px below it, a 1px top border and 20px above the heading, "Linked from 2 notes" ("1 note") in 13px 600 muted. Each row is 40px with radius 8 and `--muted` on hover: the note's color (a 10px square, radius 3), its title in `text-sm` 500, then the text around the link in 13px subtle with this note's title at 80% `--foreground`, cut with an ellipsis. A click opens that note. The rows are fetched when the note opens, when the window comes back and a second after a title edit (testids `backlinks`, `backlink`).
6. **Footer:** 40px, a 1px top border, 18px side padding (24px on the full page), `text-2xs` 400 subtle:
   - **Left:** when the note was last edited: "Edited just now", "Edited 12 min ago", the time today, "Edited yesterday", then the date (`note-panel-edited`).
   - **Right:** "Saved" or "Saving…" (`note-panel-status`), in `--destructive` if a save failed.
- Ctrl+Enter anywhere in the panel toggles done, except in a checklist item, where BlockNote uses it to tick the item. On the canvas, marking done from the panel is a canvas step (Ctrl+Z undoes it); the panel stays open on the done note. testids `note-panel-mark-done`, `note-panel-done`, `note-panel-undo-done`.

### 5.1 Editor styling (BlockNote via `@blocknote/shadcn`)
- `@blocknote/shadcn` brings its own shadcn components (on Base UI), styled by the same theme variables, so menus and popovers match (ARCHITECTURE §6, Editor notes). Set `theme="dark"` and override BlockNote's CSS variables to the tokens: editor background transparent, text `--foreground`, menus `--popover`, hover `--muted`, borders `--border`.
- **Body** uses Geist (override BlockNote's font variable so it inherits `--font-sans`) at `text-editor` (16/26) with 4px between blocks. There's one heading level, 18px at weight 600 (smaller than the 28px title, the note's main heading), with 16px above and 4px below. The `/` menu calls it "Heading".
- **Checklist:** a 16px checkbox with radius 4 and a 1.5px `--border-strong` border. Checked boxes are white-filled with a black check, and their text gets `--muted-foreground` with a strike-through.
- **Code block:** Geist Mono 13px on an `--inset` background with a 1px border, radius 8 and 12px padding.
- **Quote:** a 2px `--border-strong` left bar (radius 0), 12px left padding, muted text.
- **Image block:** radius 8 with a 1px border. The caption is `text-xs` subtle.
- **File block:** a 48px row on `--card` with a 1px border and radius 10: the file icon (20px, muted) and the name in 500. It's `--muted` on hover and when selected. Selecting it shows the toolbar, whose **Open file** button opens the vault's copy in the app Windows picks for it. A program (`.exe`, `.msi`, `.bat`, `.ps1` and the like) is shown selected in Explorer instead of being run.
- **Bookmark** (`bookmark`): a web page as a card, the way Notion shows one. 104px tall, full width, `--surface` with a 1px border and a 12px radius (hover: `--border-strong` and `--popover`). On the left, 16px × 12px padding: the page's title (`text-sm` 500, one line; the address until the preview is known), two lines of description (`text-xs` muted), and at the bottom the site's 16px icon and its domain (`text-xs` subtle). On the right, the page's image, 34% wide up to 208px, cropped to cover, behind a 1px left border; no image, no column. A click opens the page in the browser. The preview comes from the same fetch as link cards (§4.8). From the `/` menu it starts as a 40px field with a bookmark icon, "Paste a link and press Enter" (`bookmark-input`): Enter makes the card, Esc or an empty Enter removes it.
- **Pasting a URL** into the panel's body (a single http, https or mailto URL, or a `www.` address) pastes it as a link and opens a small menu just below the cursor (`paste-link-menu`, 260px, drawn like the `/` menu): "Paste as", then **Link** "Keep it as a link in the text" (highlighted) and **Bookmark** "Show the page's preview". ↑ ↓ move, Enter picks, Esc, any other key or a click elsewhere keeps the link. Bookmark takes the URL out of the text and puts a bookmark in its block's place (when the block was the URL alone) or after it. The card editor has no menu: a pasted URL stays text there.
- **Empty image or file block** (from the `/` menu): the same row, dashed `--border-strong` and transparent, with "Add image" or "Add file" in muted. Clicking it opens a 300px popover (`file-panel`) with a line of help ("Paste or drop an image into the note, or choose one.") and a full-width primary button, "Choose an image…" or "Choose a file…" (`file-panel-choose`), which opens the Windows file picker. There's no Embed tab: files come from the vault only.
- **Selected image or file block:** a 1.5px `--muted-foreground` ring inside the block with a `--marquee-fill` tint and radius 10, instead of BlockNote's blue.
- **`[[ref]]` pill** (`ref-pill`): inline-flex, `--muted` background, radius 6, padding 0 6px, a 6px gap and a 1.375 line height (so pills on neighbouring lines don't touch), the note's color dot (8px) and its title in 500 weight. Hover shows a `--muted` +4% white background. Drawing refs use the `IconScribble` 13px icon in muted instead of the dot. In a card the pill takes the card's ink (12%, 18% on hover).
  - The title is looked up when the pill shows (`refs.lookup`, batched) and again whenever something could have renamed or deleted it, so a rename shows on every pill. An empty title reads "Untitled" ("Untitled drawing").
  - A deleted target reads "Deleted note" or "Deleted drawing", muted and struck through, and opens nothing; Undo brings the title back.
  - A click opens the target: a note in the panel, a drawing in the drawing editor on the canvas (its card is placed first if it has none, and the panel closes).
- **`[[` picker** (`ref-picker`, the panel only; the `NotePage` artboard): typing `[[` opens BlockNote's suggestion menu in Sprawl's look. 340px on `--popover`, 1px border, radius 12, 6px padding, `--shadow-popover`. A "Link to" header in `text-xs` subtle, then rows of 38px (radius 8, `--muted` when selected or hovered): the note's color (a 10px square, radius 3) or the scribble, the title, and "Note" or "Drawing" in `text-xs` subtle on the right. A footer under a 1px border: "Enter to link · Esc to keep typing".
  - It lists `refs.targets` for what follows `[[` (8 at most, the open note left out), or "No notes or drawings match"; it closes once 3 more characters still match nothing.
  - Enter or a click puts the pill and a space in place of `[[` and the query. Esc closes it and keeps the text as typed.
- **Slash menu (`slash-menu`):** BlockNote runs it (filtering, arrows, Enter) and Sprawl draws it like the `[[` picker: 320px, `--popover`, 12px radius, 6px padding, the popover shadow. Two groups with a `text-xs` subtle label, **Blocks** (Paragraph, Heading, Bullet list, Numbered list, Checklist, Quote, Code block, Divider) then **Media** (Image "Paste, drop or choose an image", File "Attach any file", Bookmark "A link with the page's preview"). Each item is 44px with an 8px radius: a 16px Tabler icon in muted, the title (`text-sm`) over its subtext (`text-xs` subtle), and the block's keys on the right as a `MenuShortcut` ("Ctrl Alt 1"). Titles are sentence case. The highlighted item is `--muted`.
- **Side menu (drag handle):** BlockNote's, rendered through its shadcn package. The side menu is the drag handle alone (BlockNote's six-dot handle), so it fits the 24px gutter; its menu has Delete only. The formatting toolbar has the block type, bold, italic, underline, strike, code, nest/unnest and link, with no colors or alignment.
- **Placeholder** for an empty paragraph: "Type '/' for blocks, '[[' to link" in subtle.

---

## 5b. List view

- `--background` page. The content column is max 880px wide and centered, with 40px side padding and 36px above the header.
- **Header row:** the title "List" (`text-title`), then 24px on, the Notes / Drawings switch: tabs 34px tall, radius 9, `text-base` 500, the selected one on `--muted`. The Notes tab carries the current tab's count in `text-xs` subtle ("24 open", "5 due", "12 done" or "40 notes"; testid `list-count`), and Drawings the number of drawings (§7). On the right is a "New note" button (secondary, `IconPlus`), or "New drawing" on the Drawings side, each with a tooltip naming its shortcut (Ctrl N, Ctrl Shift D).
- **Filter bar** (20px below the header; it wraps when the column is too narrow, such as with the note panel open):
  - Left: the tabs (Open · Due · Done · All) in a bordered track (`--card`, 1px `--border`, radius 11, 3px padding). Each tab is 32px, `text-sm` 500, with the selected one on `--muted`, and shows how many notes it holds after its label in `text-2xs` (with the color and title filter applied).
  - Then six color swatch dots (14px circles). Selected dots get a 2px `--foreground` ring, and with none selected all colors show.
  - Right: a filter input (36px tall, radius 10, `--card`, an 17px `IconSearch`, the placeholder "Filter notes"; 240px wide, narrowing to 144px before the bar wraps), then a Sort `Select` of the same height (hidden on the Due tab, which always sorts by due date, and on Done, which sorts by done time).
- **Rows:** 52px tall, radius 10, 12px horizontal padding, 14px between columns, no divider. Hover gives a `--surface` background, and the keyboard-selected row gets a `--muted` background plus a 2px white bar on its left edge. The rows are a list (`role="list"`, one per due group, named by its heading) and the keyboard-selected row carries `aria-current`.
  - Columns: checkbox (20px, radius 6, 1.5px `--border-strong`) · color swatch (10px, radius 3) · **title** (`text-base` 500, ellipsis; struck through and muted when done) · first body line (`text-sm` subtle, ellipsis, takes the remaining space and is hidden when the window is under 1100px wide) · chips (checklist, due, links; same chips as the cards) · "Not on canvas" tag (`text-2xs`, `--muted` background, only when it applies) · edited time (`text-xs` subtle mono, 64px, right-aligned).
  - Hover actions replace the edited time (also while one of them has keyboard focus: Tab reaches them after the checkbox): `IconFocus2` (Show on canvas; only for a note with a card that isn't done) and `IconDots` (Place on canvas for list-only notes, Pin to sidebar or Unpin from sidebar, Duplicate, Delete; testid `list-row-pin`).
  - Show on canvas switches to the canvas, selects the card and glides it to the middle at 100% or closer.
- **Due groups** (Open and Due tabs): sticky section headings (36px, `text-xs` 600, `--background` background) with the group's row count after the name in subtle 500, 20px between groups. In order: Overdue (heading in `--due-overdue`) · Today · Tomorrow (both `--foreground`) · This week · Later (`--muted-foreground`) · No date (subtle; Open only). Within a group rows keep the tab's sort. Empty groups are hidden. ↑↓ follow the groups' order. Done and All are one flat list.
- **Done tab:** rows show the done time instead of the edited time, and the checkbox is checked (unticking undoes done).
- Ticking a row's checkbox fades the row out over 180ms in the Open and Due tabs.
- **Empty states** (DESIGN_SYSTEM §8, `IconListCheck`, 40px below the filters): each has a title, a line and a next step (PRODUCT §5).
  - Open: "All clear" · "Nothing open right now." · **New note**.
  - Due: "Nothing due" · "Add a due date to a note to see it here." · **Show open notes**.
  - Done: "Nothing done yet" · "Tick a note and it shows up here." · **Show open notes**.
  - All: "No notes yet" · "Write your first one." · **New note**.
  - With a color or title filter on: "No matches" · "No notes match these filters." · **Clear filters** (it clears the title filter and the colors).
  - testids `list-empty`, `list-empty-text`, and the buttons `list-empty-new`, `list-empty-open`, `list-empty-clear`.
- **New note** opens the note in the panel with the cursor in the title; its breadcrumb reads "Not on canvas / …" until it's placed.

## 5c. Quick capture window

- A separate frameless window, 560px wide with its height fitted to the content (min 150, max 380). It's centered horizontally at 22% of the active monitor's height (the monitor under the pointer). Transparent window background; the inner card has radius 16, a `--card` background, a 1px `--border-strong` border and `--shadow-popover`.
- **Layout** (padding 16px):
  - Top row (gap 10): `sprawl-mark-light` at 16px, then the Note | Log switch (a `ToggleGroup` in a small bordered track on `--background`: 2px padding, 26px items, `text-xs` 500, the selected one on `--muted`), and on the right `kbd Tab` "switches" in `text-2xs` subtle.
  - The text area, 12px below: borderless and transparent, 17/26, auto-growing up to 8 lines.
    - Placeholder in Note mode: "Write a note. The first line is the title. Try !tomorrow 15:00"
    - Placeholder in Log mode: "What did you just do?"
  - **Date token preview:** when a `!date` is recognized, it gets a `--muted` background highlight in the text, and a chip appears 6px under the text area: 26px tall, radius 7, `--muted`, `text-xs` 500, `IconCalendarDue` at 14px and "Due Tomorrow · 15:00".
  - Footer row, 14px below with a 1px `--muted` top border and 12px above its content (`text-2xs` subtle): `kbd Enter` save · `kbd Shift Enter` new line · `kbd Esc` close on the left, and on the right the save button, which names the destination: "Save to canvas" or "Add to today’s log" (default/white, 30px, radius 8, `text-xs` 600). It's disabled while the text is empty, and clicking it saves like Enter.
- **Saved state:** the card's contents are replaced, at 150px tall, by a centered 40px white circle with a dark `IconCheck` (22px) and, 10px under it, "Saved to canvas" or "Logged" (`text-base` 500), for 600ms. Then the window hides. Under reduced motion there's no scale animation, only a fade.
- **Open animation:** opacity 0→1 and translateY 6px→0 over 120ms.

## 5d. Tray and notifications

- **Tray icon:** `resources/tray.ico` (white arcs, multi-size for high-DPI) on a transparent background. The tooltip says "Sprawl" plus " · 2 overdue" when something is overdue.
- **Tray menu** (native): Open Sprawl · Quick capture (with its shortcut) · ─ · Pause notifications for 1 hour (shows "Resume notifications" while paused) · ─ · Quit Sprawl.
- **Toasts** are native Windows toasts, so the OS controls their look. Content rules:
  - The app name and icon come from the AppUserModelId and the installer shortcut.
  - **Title:** the note title, at most 60 characters.
  - **Body:** "Due today at 15:00", "Due today", "Due tomorrow at 09:00" or "Overdue since Mon", plus " · Next: {first unchecked item}" if there is one.
  - **Morning summary:** the title "Today in Sprawl" and the body "3 due today · 1 overdue".
  - **Missed summary:** the title "While you were away" and the body "2 reminders · 1 now overdue".
  - Use `silent: false` (the default Windows sound) for reminders and `silent: true` for the morning summary.

## 6. Daily log

- `--background` page with a centered column, max 720px wide, with 40px side padding, 36px above the header and 140px below the last section (room for the composer).
- **Header:**
  - The date as the view title (`text-title`, "Thursday, 26 November"). Next to it a "Today" tag (24px, radius 6, `--muted` background, `text-2xs`), or a "Go to today" ghost button (sm) when viewing another day.
  - On the right, 8px apart: ← and → as outlined icon buttons (36px, radius 10, `--card` on a 1px `--border`), then the month button, outlined the same way, with a 17px `IconCalendar` and the shown day's month ("November"); its tooltip is "Pick a day". → is disabled on today (transparent, `--muted` border): the log never goes past today.
  - **Month popover:** the Calendar (weeks start on Monday) with a 4px dot under days with entries; days after today are disabled. Picking a day closes it.
- **Week strip:** 24px below the header. Seven equal cells 8px apart, 68px tall, radius 12, `--surface` with a 1px `--muted` border, `--popover` on hover. It shows the last 7 days ending today while the selected day is among them; further back, the 7 days ending on the selected day.
  - Each cell shows the weekday (`text-2xs` subtle, muted when selected) above the day number (18px 600).
  - Days with entries get a 5px `--muted-foreground` dot underneath.
  - The selected day has a `--muted` background, and today has a `--border-strong` border.
- **Summary tiles:** 24px below the strip, three equal tiles 12px apart: `--card`, 1px border, radius 12, 14px/16px padding. Each has a value (24/30 600, tabular figures) over a `text-xs` muted label: "3 / notes done", "2 / things logged", "5 days / in a row" (singular for one). The streak counts the days in a row with entries ending on the shown day; on today with nothing yet it counts up to yesterday. It reads "–" until it loads.
- **Entries list:** 28px below the tiles, rows 2px apart. Each row is at least 48px tall: radius 10, 12px horizontal padding, no divider, a `--surface` fill on hover. It's a grid of 64px (time), 28px (icon), the text, and an auto column (the color tag or the hover actions), 8px apart.
  - **Time:** Geist Mono (`font-mono`) `text-xs` subtle. Clicking it on a manual entry edits it.
  - **Done entry:** an 18px `IconCircleCheck` in `--foreground`, the note title in `text-base`, and the note's color tag on the right: 24px, radius 6, in the note's own background and text colors, with an 8px swatch dot and the color name ("Sage") in `text-2xs`. Clicking the title opens the note panel.
  - **Manual entry:** an 18px `IconPencil` in subtle, then the text in `text-base` with inline markdown (bold, italic, code, links; links open in the browser). Hovering reveals edit and delete icon buttons (28px) on the right. Edit turns the text into an input (Enter or leaving it saves, Esc cancels); the time field reads typed times like the due time (9, 930, 9:30). Delete shows "Deleted · Undo".
  - A done entry whose note is deleted shows the title as it was when done, with no color tag, and doesn't open.
- **Carried over:** 32px above, the heading "Carried over from yesterday" (`text-xs` 600 muted), then rows 6px apart: 44px tall, radius 10, a 1px `--muted` border, 12px padding, with a 10px color swatch (radius 3), the title in `text-base` and an "Open" ghost button (30px, `text-xs`).
- **Composer:** floats at the bottom of the view over a fade from transparent to `--background` (32px above it, 20px below), centered on the same 640px as the column. On another day, Enter adds the entry at the current time of day on that day.
  - A bar 52px tall with radius 14: `--card`, 1px `--border` (`--border-strong` while focused) and the toolbar shadow. Inside: an 18px subtle `IconPencil`, the input (`text-base`, placeholder "What did you just do?") and an "Enter" key hint (34px, radius 9, `--muted`, mono `text-2xs`).
  - On submit, the new row slides in at the right time position and gets the highlight from DESIGN_SYSTEM §6. Any entry new since the day last loaded (say, a note marked done on the canvas) gets the same one-time highlight.
- **Keys:** Ctrl+[ and Ctrl+] step back and forward a day while the log is showing.
- testids: `log-page`, `log-date` (with `data-day`), `log-today-tag`, `log-go-today`, `log-prev`, `log-next`, `log-calendar`, `log-month-picker`, `log-strip-day` (with `data-day`, `data-selected`, `data-today`, `data-has-entries`), `log-summary` (tiles `log-summary-done`, `log-summary-logged`, `log-summary-streak`), `log-entry` (with `data-kind`), `log-entry-time`, `log-entry-text`, `log-entry-color`, `log-entry-open`, `log-entry-edit`, `log-entry-delete`, `log-carried-row`, `log-carried-open`, `log-composer`, `log-empty`.
- **Empty day** (DESIGN_SYSTEM §8, 28px below the tiles): `IconNotebook`, "Nothing logged yet", "Mark a note done, or write what you just did below." and a **Log something** button that puts the cursor in the composer (testid `log-empty-write`).

---

## 7. Drawings in List

There's no Drawings page: drawings live on the canvas (§4.6), and the List's Drawings side shows them all. Built to the `List` mockup.

### 7.1 Switch
- The List header's Notes / Drawings switch (§5b). Drawings (`list-kind-drawings`) always carries the number of drawings (`list-count-drawings`); the notes' count shows only while Notes is picked. Picking a List tab from elsewhere (the morning summary's Due) shows Notes. The pick isn't remembered across launches.
- On the Drawings side, the header's button is **New drawing** (`list-new-drawing`). The notes' filters and keys aren't there.

### 7.2 Grid
- 24px under the header, in the same 880px column: a CSS grid of `repeat(auto-fill, minmax(200px, 1fr))` with 16px gaps (three across at full width). Every live drawing, the most recently edited first (testid `drawing-grid`).
- **Tile** (`drawing-tile`): `--card` with a 1px `--border`, radius 14, overflow hidden. On hover the border goes `--border-strong` and it rises 2px (180ms ease-out; not with reduce motion).
  - **Thumbnail** (`drawing-tile-thumb`): 150px tall on `--inset`, 12px padding, `object-fit: contain`. Before anything is drawn, a 24px `IconScribble` in subtle.
  - **Footer:** 12px × 14px padding. The title (`drawing-tile-title`) in `text-base` 500, truncated, then (`drawing-tile-meta`) in `text-sm` subtle: "On canvas · edited 2h ago" or "Not on canvas · edited 12 Nov" (the List's own edited times: now, 5m, 2h, 3d ago, then the date).
  - **Click or Enter** opens it on the canvas: the view switches, glides to its card and starts drawing in it. A drawing with no card gets one in the middle of the last view first.
  - **Menu** (`drawing-tile-menu`, `IconDots`, 30px, top right on a `--popover` chip; it shows on hover or focus): **Rename** (`IconCursorText`; the title becomes an input in place, Enter or a click away saves, Esc cancels, a blank title goes back to "Untitled drawing") · **Place on canvas** (`IconLayoutDashboard`, for a drawing with no card; it gets one in the middle of the last view) or **Show on canvas** (`IconFocus2`; switches to the canvas, selects the card and glides to it) · **Duplicate** (`IconCopy`; a copy of the scene and thumbnail with no card, "Duplicated") · **Delete** (`IconTrash`, destructive). Testids `drawing-tile-rename` (input `drawing-tile-rename-input`), `-place`, `-show`, `-duplicate`, `-delete`.
  - **Delete** asks first (§11, testid `drawing-delete-confirm`): "Delete this drawing?", "“Title” and its card on the canvas go to the trash. It's deleted for good after 30 days.", Cancel and a destructive Delete. Then "Deleted · Undo".
- **New drawing tile** (`drawing-tile-new`), after the drawings: at least 214px tall, a 1px dashed `--border-strong` border, radius 14, `IconPlus` 22px, "New drawing" in `text-sm` 500 muted and "Ctrl Shift D" in Geist Mono `text-2xs` subtle. Hover brightens the border and text. It makes a drawing in the middle of the canvas view and starts drawing in it, as Ctrl+Shift+D does.
- **Empty:** the empty state (`drawings-empty`) with `IconScribble`, "Sketch something", "Press D on the canvas, or start one here." and a New drawing button (`drawings-empty-new`).

### 7.3 New drawing
- **Ctrl+Shift+D** works in every view, but not while a drawing is open: it switches to the canvas and starts a 640×420 drawing in the middle of the view. The palette's **New drawing** does the same.
- **New drawing here** on the canvas menu starts one centered on the clicked point.

---

## 8. Command palette (Ctrl+K)

Opened with Ctrl+K from anywhere (the note editor too; Ctrl+K again closes it) or the sidebar's search box (§2). Artboard: `CommandPalette`.

- A shadcn `Dialog` holding the `Command` (cmdk) list: 640px wide (at most the window less 32px), 13vh from the top, 16px radius, `--card` with a `--border` hairline and `--shadow-palette`. The overlay is `--overlay` with a 2px backdrop blur.
- **Opens** with a 200ms fade, a 98% scale and a 6px drop (ease-out); with reduce motion it just appears.
- **Input row:** 60px tall, 20px side padding, 1px bottom border. `IconSearch` 20px muted, the input at 17px with the placeholder "Search notes, drawings and the log, or type > for commands" in `--subtle-foreground`, and an `Esc` kbd on the right.
- **List:** up to 460px (or 60vh) tall, scrolling, 8px padding. Groups **Notes**, **Drawings**, **Log**, then **Commands** (a group with nothing in it doesn't show), with headings in `text-2xs` 500 `--subtle-foreground` (12px side padding, 10px above, 6px below).
- **Rows:** 44px, 12px side padding, 10px radius, 12px gap, `text-base`. The selected row (keyboard or hover) gets `--muted`. The first result is selected after every keystroke.
  - **Note:** a 12px swatch (4px radius) in the note's bright hue, the title in 500 (muted "Untitled" when empty), the snippet in `text-xs` subtle, truncated (the first line of the body for a recent note), and on the right in `text-2xs` subtle: "Overdue", "Due Fri", "Done", or where it lives ("Canvas", or "List" for a note with no card).
  - **Drawing:** a 16px muted `IconScribble` in the swatch's 20px slot, the title in 500 (muted "Untitled drawing" when empty), the snippet of the text drawn in it, and "Canvas" or "List" (no card) on the right.
  - **Log entry:** a 16px muted `IconNotebook` in the same slot, the entry's snippet in `text-base` at 90% foreground, and when it was written on the right: "Today 14:05", "Yesterday 09:30", "28 Nov 16:00".
  - **Matched words** in titles and snippets are `<mark>`s: `--foreground` on a 12% foreground tint, 3px radius. A snippet is the best stretch of the text around the matches, with "…" where it was cut.
  - **Command:** a 28px `--muted` tile (8px radius) with a 16px icon, the label, and its keys as `kbd`s on the right.
- **What it finds:** with no query, the three open notes edited last, then every command. A query runs `search.query` (ARCHITECTURE §5): notes (done ones too), drawings and manual log entries in which every word typed starts a word of the title or the text, case and accents aside, up to eight of each, title matches first, then the most recently edited. Commands match when every word starts a word of the label or its keywords. `>` lists commands only.
- **Commands:** New note (Ctrl+N), New drawing (Ctrl+Shift+D, §7.3), Go to canvas / list (Ctrl+1 / 2), Go to today's log (Ctrl+3; it shows today even when the log was left on another day), Collapse sidebar or Expand sidebar (Ctrl+\, also found by "toggle"), Zoom to fit (Shift+1), Show done notes or Hide done notes, Make text bigger / smaller (Ctrl+Shift+= / -), Reset text size (Ctrl+Shift+0), Keyboard shortcuts (`?`, also found by "help"; it opens the sheet, §12), Export vault (also found by "markdown"; the same as Settings → Export…, §9), Back up now (the same as Settings → Back up now), Open settings (Ctrl+,).
  - New note makes a card in the middle of the canvas view, ready to type in (switching to the canvas first), or a list-only note when the List is showing.
  - Zoom to fit switches to the canvas first.
- **Enter on a note** opens it in the panel. If it has a card on show, the canvas (switching to it if need be) selects the card and glides (240ms) to center it in the space the panel leaves.
- **Enter on a drawing** opens it in the drawing editor on the canvas, placing its card in the middle of the view first if it has none (as a `[[link]]` to it does, §5.1). The panel closes.
- **Enter on a log entry** closes the panel and opens the Daily log on that day, scrolled to the entry, which gets the one-time row highlight (DESIGN_SYSTEM §6).
- **Empty:** "Nothing matches. Press Enter to create a note called “q”." (Enter does it, as New note does, with that title.) With `>`: "No commands match."
- **Footer:** 40px, 1px top border, `text-2xs` subtle hints: `↑↓ move`, `Enter open`, `Esc close`, and "Type > for commands only" on the right.
- **Focus:** after a result runs, focus stays where it put it (a new card's title). Esc gives focus back to what had it before.

---

## 9. Settings

- **Layout:** the top bar is empty. Below it, a column up to 920px wide (36px top and bottom padding, 40px sides) holds the section menu on the left and the chosen section on the right, 40px apart. The scrollbar's gutter is always reserved, so the column doesn't shift when a long section scrolls.
- **Section menu:** 200px wide. "Settings" in `text-title` 600 sits 16px above the rows, inset 12px. Each row is 36px, radius 8, an 18px icon and the label in `text-sm` 500, `--muted-foreground`; hover and the current section are `--muted` with `--foreground` text. Sections: General, Appearance, Canvas, Notifications, Quick capture, Backup and export, Shortcuts, About. Settings opens on General.
- **Section:** it starts 52px down so its title lines up with the first menu row. The title is `text-lg` 600, then a one-line blurb in `text-sm` muted, then (20px below) a card: `--card` background, a 1px `--muted` border, radius 14, rows split by 1px `--muted` lines.
- **Row:** at least 64px, padding 12/18. The label is `text-base` 500 with an optional description under it in `text-xs` muted; the control sits on the right. Buttons are `secondary` at the default size; one-of-N choices are the bordered `SegmentedControl` (`md`). A row whose feature isn't built yet shows a "Coming soon" badge (`text-2xs` 500 on `--muted`, radius 6) after its label, and its control is disabled.
- **Sections:**
  - **General** ("Where your notes live and how Sprawl runs."): Vault folder, its path under the label in mono `text-2xs`, with a "Change…" button (a failed switch shows its error under the path in destructive text); Keep Sprawl running in the background (Switch, "Needed for reminders and quick capture. Closing the window hides Sprawl to the tray."); Start Sprawl when Windows starts (Switch, "Starts hidden in the tray.").
  - **Appearance** ("Make Sprawl easier on your eyes."): Text size (Small | Default | Large | Larger, "Scales the whole app. Ctrl+Shift+= and Ctrl+Shift+- work anywhere."); Sidebar (Labels | Icons only, "Ctrl+\ toggles it.", the same choice as Ctrl+\); Reduce motion (Switch, "Turns off slides, lifts and glides. Follows Windows by default."; while Windows has animation effects off it stays on and disabled, reading "On, because Windows has animation effects turned off.").
  - **Canvas** ("How the board behaves."): Snap to grid (Switch, "Cards line up on the 8px grid as you drag them.", on by default; off, moves, resizes and new cards land where they are put, as Alt does for one drag); Show done notes (Switch, "Done notes stay on the board, faded and struck through.", the same setting as the canvas top bar's toggle).
  - **Notifications** ("Reminders arrive as Windows notifications."): Due reminders (Switch); Morning summary (a time `Select` in 30-minute steps plus a Switch); Test notification ("Send a test"). If Windows blocks Sprawl's notifications, the card starts with a row in `--due-overdue` text, "Windows is blocking Sprawl's notifications", with an "Open Windows settings" button.
  - **Quick capture** ("Jot something down from any app."): Shortcut (a `ShortcutRecorder` showing the current combo as `kbd` keys; click "Change", press the new combo, and conflicts show "Already used by another app" in destructive text); Default mode (Note | Log, "What the window opens in.").
  - **Backup and export** ("Your data stays yours, in plain files."): Daily backup (Switch, "Keeps the last 7 as zip files in your vault."), Back up now, Export as markdown ("Export…", "A folder of .md notes, .excalidraw drawings and your attachments."). Export asks for a folder in the Windows folder picker, writes `export-YYYY-MM-DD` inside it (ARCHITECTURE §7) and shows the "Exported your notes" toast; the button reads "Exporting…" and is disabled until it's done. Back up now writes today's zip into the vault's `backups/` folder (ARCHITECTURE §3) and shows the "Saved backup" toast; it reads "Backing up…" while it runs. Turning Daily backup on backs up today at once if there's no zip for today yet.
  - **Shortcuts** ("The ones that work everywhere in Sprawl."): read-only rows with the keys as 26px `kbd`s: Search and commands, New note, Go to Canvas / List / Daily log, Settings, Toggle sidebar, Bigger text, Smaller text, Default text size, and Quick capture (its current combo, "Works from any app. Change it under Quick capture."). A last row, "Every shortcut", has a Show all button that opens the shortcuts sheet (§12; testid `settings-shortcuts-sheet`).
  - **About** ("License and source."): one card with `sprawl-mark-gradient` at 40px, "Sprawl" in `font-brand` `text-lg` 600 with the version 8px after it (Geist Mono `text-xs`, `--muted-foreground`, from package.json), and "Open source under the MIT license · GitHub" (the link opens the repo).

---

## 10. Onboarding (first launch only)

- A full window on `--background` with the canvas dot grid (24px, 70% opacity) and four faded sticky notes (sand, sky, sage and rose, 50–55% opacity, tilted 4–7°) near the corners. They're decoration only.
- In the middle, a card 440px wide: padding 40, radius 22, `--card` at 90% with a slight backdrop blur, a 1px `--border` and `--shadow-palette`. It rises in (fade and 12px up) when it appears. Its contents are centered:
  - `sprawl-mark-gradient` at 56px.
  - "Welcome to sprawl", 24px below, in Sora 600 (`font-brand`) at 30/38 with -0.02em tracking.
  - "Notes, to-dos, sketches and a daily log. All on one canvas, all on your machine." at 16/24, muted.
  - The vault picker, 28px below and left-aligned: the label "Keep your notes in" (`text-xs` 500), a read-only input showing `Documents\Sprawl` (42px, radius 10, `--background`, Geist Mono `text-xs`) and a "Choose…" button (secondary with a border, 42px, radius 10). Under them, in `text-xs` subtle: "A normal folder. Put it in OneDrive or Dropbox if you want it backed up." An error replaces that line, in `--destructive`.
  - A **Start** button, 24px below (default/white, full width, 46px, radius 12, 15px 600).
- After Start, the canvas loads empty and shows the start screen (§4.1a).
- **Welcome board** ("Open the welcome board"): five notes centered on the view, slightly apart and in five colors, each teaching one thing. They're placed in one batch, so one Ctrl+Z takes them all away. The copy lives in `welcomeBoard.ts` and must match what the app really does.
  - Sand, "Drag me around": "Notes go anywhere. Hold Space and drag to pan, Ctrl + scroll to zoom."
  - Sky, "Open a note": "Select it and press Enter for the full editor: headings, lists and checklists."
  - Rose, "Give it a due date": "Right-click → Due date… It shows up in List, with a reminder if you pick a time."
  - Sage, "Tick it off": "Ctrl + Enter marks it done. It lands in today's log."
  - Lilac, "Find anything": "Ctrl + K searches your notes and runs every command."

### 10a. Can't open the vault

Shown instead of onboarding when the remembered vault's database won't open (PRODUCT §5; testid `vault-error`). The same full window, backdrop and 440px card as onboarding, rising in the same way. Centered:
  - A 56px tile (radius 16, `--background`, a 1px `--border`) holding a 28px icon in `--destructive`, the screen's only color: `IconLock` when another program holds the database, `IconDatabaseX` when it's damaged, `IconDatabaseExclamation` when a newer Sprawl made it.
  - "Sprawl can't open your vault", 24px below, in Sora 600 at 24/32 with -0.02em tracking.
  - What happened and what to do, at 15/24 muted (testid `vault-error-text`):
    - Locked: "Another program is using its database. Close that program, then choose this folder again."
    - Damaged: "Its database is damaged. Unzip the newest backup into a new folder, then choose that folder."
    - Newer: "A newer version of Sprawl made it. Update Sprawl to open it, or choose another vault."
  - 28px below, left-aligned: the label "Vault folder" (`text-xs` 500) over the vault's path in the same read-only mono field as onboarding, scrolled to its end. If the folder picked next won't open either, "Couldn't open a vault there. Choose another folder." shows under it in `--destructive`.
  - 24px below, two 42px buttons side by side, radius 10: **Open backup folder** (secondary with a border; testid `vault-error-backups`) shows the vault's `backups/` in Explorer, or the vault folder when it has none, and **Choose another vault** (default/white, 600; testid `vault-error-choose`) opens the folder picker, starting in this vault, and opens the vault chosen there.

---

## 11. Dialogs and toasts

Artboard: `MenusToasts`.

- **Confirm dialog** (AlertDialog): 420px wide, 24px padding, radius 16, `--card` with a `--border` hairline and `--shadow-palette`. A `text-lg` 600 title, the description in `text-sm` muted 8px below, then 22px further down Cancel (outlined: `--popover` with a `--border` hairline) and the confirm button, both 36px with a 10px radius. For deletes the confirm button is solid `--destructive` with `--background` text; otherwise it's white.
  - It's used only for: changing the vault and deleting a drawing.
  - Note deletes don't confirm, because the "Deleted · Undo" toast covers them.
- **Toasts** (Sonner, bottom center 88px up so they clear the canvas toolbar and the log composer, 4 seconds): 380px wide and 48px tall, `--popover` with a `--border` hairline, radius 12, `--shadow-popover`, 14px left and 8px right padding, 10px gaps. Each has an 18px icon, the message in `text-sm`, and an **Undo** button (32px ghost, 600) where it applies (testid `toast-undo`).
  - "Marked done · Undo" (`IconCheck` in `--foreground`), "Deleted · Undo" (`IconTrash`), "Duplicated" (`IconCopy`), "Pinned to the sidebar" / "Unpinned from the sidebar" (`IconPin` / `IconPinnedOff`), "Copy some text first, then paste it here" (`IconClipboardText`), "Test notification sent" (`IconBell`). Icons are `--muted-foreground` unless noted.
  - "Exported your notes" (`IconFileExport`) has a **Show folder** button in Undo's place (testid `toast-show-folder`), which opens the export in Explorer. "Exported the note" (the panel's Export as markdown) has **Show in folder** instead (testid `toast-show-file`), which selects the `.md` in Explorer.
  - "Couldn't save. Retrying…", "Couldn't export your notes" and "Couldn't export the note" are error toasts with `IconAlertTriangle` in `--destructive`, the only color a toast uses.
  - "Saved backup" (`IconArchive`, from Back up now) has **Show in folder** too (testid `toast-show-file`), which selects the zip in Explorer. "Couldn't back up your vault" is an error toast like the export ones.
- **Tooltips** name the action and its key on every icon button (DESIGN_SYSTEM §7).

---

## 12. Shortcuts sheet (`?`)

Artboard: `Shortcuts`. It opens with `?` (Shift+/), but only while nothing is being typed; `?` again closes it. It also opens from Help and shortcuts in the sidebar (§2), the palette's Keyboard shortcuts (§8), and Settings → Shortcuts → Show all (§9). Esc or the close button closes it. testid `shortcuts-sheet`.

- A dialog 900px wide (at most the window less 32px), 80px from the top, radius 18, `--card` with a `--border` hairline and `--shadow-palette`, over `--overlay` with a 2px blur. It opens like the palette (fade and 98% scale) and scrolls if the window is short.
- **Header** (22px top, 18px bottom, 28px side padding, a 1px `--border` below): "Keyboard shortcuts" in `text-lg` 600. On the right: "Everything also works with the mouse. Ctrl K finds any action." in `text-xs` subtle, then a 32px close button (`IconX`, tooltip "Close" with Esc; testid `shortcuts-sheet-close`).
- **Body:** three columns 32px apart (24px top, 28px sides and bottom). Each group has a `text-xs` 600 muted heading 10px above its rows. Rows are 36px with a hairline below: the label in `text-sm`, then each key as a 24px `kbd` (at least 24px wide, 6px radius, `--muted` with a `--border` hairline, Geist Mono `text-kbd`). testid `shortcut-<id>` per row.
  - **Everywhere:** Search and commands (Ctrl K) · New note (Ctrl N) · New drawing (Ctrl Shift D) · Quick capture (its current combo, read when the sheet opens) · Canvas · List · Log (Ctrl, 1 2 3) · Toggle sidebar (Ctrl \) · Text size (Ctrl, Shift, + − 0) · Settings (Ctrl ,) · This sheet (?).
  - **Canvas:** Select · Hand (V, H) · Sticky note (N) · Drawing (D) · Image (I) · Link (L) · Pan (Space, drag) · Zoom in · out · reset (Ctrl, + − 0) · Zoom to fit (Shift 1) · Select all (Ctrl A) · Duplicate (Ctrl D) · Front · back (Ctrl, ] [) · Undo (Ctrl Z) · Redo (Ctrl Shift Z) · Delete (Del).
  - **Notes and log:** Open selected note (Enter) · Mark done (Ctrl Enter) · Full page (Ctrl Shift Enter) · Close · step back (Esc) · Block menu (/) · Checklist item ([ ]) · Previous · next day (Ctrl, [ ]).
  - *later: phase-9 adds linking with `[[`.*
