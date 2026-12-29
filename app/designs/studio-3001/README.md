# Studio 3001 — example UI for Tessera Studio

A standalone, clickable interface study for the developer-facing studio.
Same visual language as the current studio (ink shell, orange accent, sage stage,
block cards), with one change in behaviour: **summon, don’t navigate.**

- **Open it:** double-click `index.html` — no build, no server, no dependencies.
- **Nothing here is wired to the real app.** All data is mock data in `js/data.js`.
- **It does not touch `src/`.** This folder is a design reference to port from.

## What to try

1. **Click a block** → the inspector appears beside it; click empty canvas or `Esc` to dismiss.
2. **Click the Tests or Code chip** in the top bar → that tool opens in the right deck.
3. **Press `⌘K` / `Ctrl+K`** → command palette: tools, actions, blocks, “Ask AI…”.
4. **Tune:** click the **Tune** pill, raise **Reliability** above 70, then run tests (`T` → Run tests).
   The failing test turns green. Tuning also marks code **Not aligned**.
5. **AI Co-op:** type `/code` to align the app, `/tests`, `/add cache`, `/status`, `/help`.
   Natural language works too (“make it faster”).
6. **Blocks:** press `A` or click the grid icon in the left rail → flyout; click or drag a block onto the canvas.
7. **Projects:** click the project name in the top bar → switch between Hookline, Kiln & Co.,
   Pulse, or **New project** (a brief-first draft you can commit).
8. **Layouts:** `1` Build, `2` Review, `3` Ship. `F` collapses the deck to focus the canvas.
9. **Deck:** drag its left edge to resize; the rail icons switch tools; clicking the active
   rail icon collapses the deck; the pane header can maximize or close it.
10. **Preview:** toggle Blueprint / Live app, desktop / mobile, filter deliveries, select rows.
11. **Designs:** click a direction to apply it — the preview adopts its palette and type.
12. **Inspector → View code** jumps to the file and highlights the block’s line range.

Keyboard shortcuts are listed in-app via `?` or the palette.

## Principles

- **The work is the interface.** Blueprint graph, preview, tests, code and the AI transcript
  carry the screen; chrome is thin and neutral.
- **Present when needed, gone when not.** Tools dock in a collapsible deck, the inspector floats
  on selection, tuning is a pill, Co-op is a prompt bar, the palette is a flyout.
- **Same visual language.** Tokens are copied from the studio (`css/tokens.css`); no new palette,
  no decorative motion. Transitions only explain where a surface came from (120–180 ms).
- **No text without a purpose.** Labels name things or trigger actions.

## How to extend it

| To add… | Do this |
|---|---|
| A new tool/section | Add one entry to `T.tools` in `js/tools.js` (`id`, `label`, `icon`, `shortcut`, optional `badge`/`headActions`, `render`). Rail, palette, shortcuts and status chips pick it up. |
| A block type | Add it to `T.catalog` in `js/data.js`; it appears in the flyout and palette automatically. |
| A shortcut | Add a case in the `keydown` handler in `js/app.js` and list it in `renderShortcuts` (`js/palette.js`). |
| A colour / spacing change | Edit `css/tokens.css` only; components reference tokens. |
| A project sample | Add an object to `js/data.js` and its id to `T.projectOrder`. |

## Files

```
designs/studio-3001/
  index.html            entry — opens from disk (classic scripts, local fonts)
  fonts/                Bricolage Grotesque, DM Sans, JetBrains Mono, Fraunces (woff2)
  css/
    tokens.css          colours, type, radii, layout, motion (mirrors the studio)
    base.css            reset, buttons, inputs, toast, overlays
    shell.css           top bar, block rail, canvas, inspector, tuning, Co-op
    deck.css            right tool rail + all pane styles + mock preview apps
    palette.css         command palette, shortcut sheet
  js/
    icons.js            inline SVG icon set + logo mark
    data.js             mock projects, block catalog, code, tests, docs, designs, plans
    state.js            tiny observable store (persists layout to localStorage)
    tools.js            tool registry + pane renderers (preview, designs, tests, code…)
    canvas.js           graph lanes, test pills, inspector, tuning bench
    palette.js          ⌘K command palette, block flyout, shortcut sheet
    coop.js             Co-op bar/transcript, slash commands, scripted replies
    app.js              shell, actions, keyboard, drag/drop, tests/code flows
```

## Porting notes (for the real studio)

The interaction model maps cleanly onto the current React app:

- Move the Project-menu modals (Tests, Docs, History, Production plan, Config, Project Brief)
  into a single right-side pane that shares the current stage area; keep the tab rail as the
  switch and allow collapse to the rail.
- Keep `Header` chips but make Tests/Code chips open the pane at that tool; replace the Project
  menu with a project switcher popover + palette.
- Add a small command registry (tools + actions + add-block + ask-AI) that the palette,
  shortcuts and chips all read from.
- Collapse `TuningBench` into the pill/panel pattern; make the inspector a positioned overlay
  tied to `selectedBlock`.
- `state.js` persistence is layout-only; the real studio already persists snapshots in
  `tessera:project:v1` — the deck/tool/width/coop keys could live under `tessera:layout:v1`.
