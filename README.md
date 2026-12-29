<p align="center">
  <img src="designs/taraskit-logo.png" width="140" alt="TarasKit logo" />
</p>

# TarasKit

**TarasKit is an open-source, developer-first programming flow for building complex apps with AI — without giving up control.**

This repo contains two layers:
- **TarasKit (open source)** — the workspace + blueprint format, schema, CLI, MCP server, orchestrator and agents. A workspace is a portable folder you can commit, inspect and drive from any MCP-capable tool.
- **TarasKit Studio** — the included visual client: one way to work with the open format. You can also use the CLI or bring your own coding agent.

TarasKit is for developers who want AI leverage **and** to stay the architect. You shape the blueprint: blocks, system boundaries, data model, constraints, design direction, tests and tuning. AI does the heavy lifting inside that blueprint at speed. A deterministic compiler turns it into a plan, the builder updates the real app in place, and every change stays visible, aligned, testable and reversible.

It works for **senior engineers** who want to protect architecture and move faster — and for **juniors** who want to learn system design by doing it. The blueprint makes architecture visible and editable: you can see the blocks, connections, roles, data model and trade-offs, change one thing, and watch what it affects. Start simple, ask AI to explain or propose, and grow into designing the system yourself.

You keep your skills sharp because you are still designing systems, making trade-offs, reviewing diffs, writing tests and owning decisions — not prompting a black box and hoping.

**TarasKit is not another prompt-to-app generator.** The brief is only the seed that starts a blueprint. The product is the flow: developer-authored architecture + AI speed + a compiler that disposes.

**New here?** Read the [Studio guide](docs/studio-guide.md) for a quick start, a tour of every component, and what happens behind the scenes. In Studio, press `G` or click the book icon for the in-app guide.

Everything runs locally and works offline by default. With no orchestrator running, the “AI” is deterministic so the flow is testable and repeatable. Optionally, start the local orchestrator to route AI Co-op and blueprint work through real OpenCode agents (see **Real AI (optional)** below). Bring your own MCP agent too — the blueprint is the shared contract.

## Why TarasKit

| You want… | TarasKit gives you… |
|---|---|
| **Stay in control — and learn as you go** | An explicit blueprint you own: blocks, system connections, constraints, App Model, design, tests, config and tuning. It makes system design visible, so juniors can learn by changing one piece and seeing the effect, and seniors keep full control. AI edits it only through validated tools. |
| **Move at AI speed** | `/code` updates the whole generated app in place, focused on what changed — never from scratch, never per block. |
| **Build complex apps comfortably** | System blocks, D1/Postgres targets, roles, flows, jobs, tenant boundaries, app tests, live runner, health strip and deploy — all visible in one flow. |
| **Keep your skills sharp** | You design architecture, steer trade-offs, review diffs and tests, and keep real code ownership. Ask AI to explain a block or connection, or propose the next step — then decide yourself. |
| **Use the AI you prefer** | Built-in AI Co-op or any MCP-capable coding agent side by side (OpenCode, etc.) on the same workspace contract. |

## The flow

1. **Seed** — start from a brief (idea, problem, audience, optional design references). It seeds the blueprint; it does not replace your judgement. Simple apps can stay simple; complex apps reveal their structure as you go.
2. **Shape** — edit the program graph, system connections, constraints, App Model, tuning bars, design direction, tests and config in Studio, or direct an agent in AI Co-op / through MCP.
3. **Compile** — the deterministic compiler turns the blueprint into the graph, strategy, config, preview and test intent. AI proposes; the compiler disposes.
4. **Align** — `/code` updates `app/` in place. When the blueprint moves on, Studio shows **Code not aligned** and exactly what changed and which blocks are impacted.
5. **Run, test, ship** — live generated app, real `node --test` app tests, health strip, per-project git, Workers deploy/share.

## Run it

```bash
cd /home/rasha/tessera
npm install
npm run dev
```

Open **http://localhost:5173**. That URL always serves the latest code while the dev server is running.

### Prefer a built file?

```bash
npm run build
```

- `npm run build` type-checks the app, bundles it, and then inlines everything (JS, CSS, fonts) into **`dist/index.html`**.
- Double-click `dist/index.html` — it works straight from disk (`file://`), no server needed.
- Double-clicking the repo’s root `index.html` also redirects to the built file when opened from disk.
- Or serve the build with `npm run preview` and open **http://localhost:4173**.

If the page looks unchanged after pulling new work, run `npm run build` again (for the file/preview route) or restart `npm run dev`.

## Real AI (optional)

The studio stays on the offline scripted engine unless the local orchestrator answers on `http://127.0.0.1:4317`.

1. Build the MCP server (once, or after `taraskit-mcp/` changes):
   ```bash
   cd taraskit-mcp && npm install && npm run build
   ```
2. Start the orchestrator:
   ```bash
   cd orchestrator && npm install && npm run dev
   ```
   When the `opencode` CLI is on your PATH, the orchestrator runs in **opencode** mode and spawns `opencode run --agent taraskit-coop --format json` per project workspace. Set `TARASKIT_OPENCODE=off` to force scripted mode (or if OpenCode is not installed).
3. Keep the studio running on http://localhost:5173. When the orchestrator is online, brief commits and AI Co-op prompts go to it, and OpenCode can call the `taraskit-mcp` contract tools (`get_project`, `update_app`, `set_model`, `set_tests`, `set_design_directions`, `add_block`, `validate`, `compile`, `run_tests`, `commit_snapshot`, …) via the workspace's generated `opencode.jsonc`. Each project gets a workspace at `~/.taraskit/projects/<projectId>/` holding `.taraskit/project.json` (the contract), `.taraskit/coop-session.json` (session id, metrics, events), `.taraskit/code.json` + `app/` (generated app files, manifest, optional `app/code-map.json`), a `.opencode` link to the repo agents/skill, plus `.mcp.json` + `AGENTS.md` for any external MCP harness. **`/code` in AI Co-op** (or chat “scaffold the app”) runs `taraskit-builder` (or a deterministic fallback in scripted mode) and writes the whole app into `app/`; an external harness can do the same through MCP and Studio picks it up by watching the workspace.

If the orchestrator is not running, the studio falls back to its scripted engine automatically; OpenCode-only slash commands show a hint.

### Example project + command-line OpenCode

Try the **Tool Library** example end to end without using Studio Co-Op: see
[`examples/tool-library/README.md`](examples/tool-library/README.md) and
[`examples/tool-library/brief.json`](examples/tool-library/brief.json).

```bash
cd /home/rasha/tessera
npm run taraskit -- new "Tool Library" --brief examples/tool-library/brief.json
cd tool-library        # created in the current directory by default (use --dir or --library for ~/.taraskit/projects)
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/tool-library/setup-prompt.md)"
node /home/rasha/tessera/scripts/taraskit.mjs code
```

`taraskit new` creates a portable workspace folder in the current directory (`./<slug>/`)
with its own git repo, contract, MCP config and agents link. The orchestrator registers
the path in `~/.taraskit/workspaces.json` so Studio discovers it automatically; existing
workspace folders can also be opened from **Open project… → Open workspace folder**.


## What’s inside

| Area | What it does |
|---|---|
| **Project Brief** | Lives in the **Project menu** — the seed for the blueprint, not the product. Idea + problem + audience, a 0–5 direction-count slider, context files, and an optional **UI design** section for inspiration links and reference images. **Commit brief** starts the blueprint; you then shape blocks, system, model, design, tests and tuning directly or with an agent. |
| **Program graph** | Your architecture surface, built from a **per-app closure** — the minimum blocks this app needs on one machine: Interfaces (UI for people, API for programs, MCP for agents, Messages for email), Core loop (Logic, Store), and Modifiers (Cache, Queue, Realtime, Auth, Search, Rate limit, Telemetry). AI can propose blocks; you can add, remove, rewire, override runtime/hosting and inspect every block. Input/output are **port directions**, not blocks. |
| **New project** | Project switch → **New project** creates a fresh blueprint and opens the Project Brief to seed it. Committing starts the compiled blueprint; you stay in control from there. Saved and on-disk workspaces can be reopened from the switch. |
| **Tuning bench** | Eight bars (performance, speed, reliability, concurrency, cost, security, observability, consistency). Pausing a drag recompiles blocks, code, architecture, data plan and telemetry. |
| **Live stage** | Working preview of the generated app (desktop/mobile), test bench with runtime log, generated `taraskit.tsr` code, production runbook. A new project starts brief-only: after committing the brief the graph/UI/tests show a blurred working skeleton with AI progress until setup is ready (no placeholder content). Preview has **Blueprint preview** / **Live app** modes: Live app starts the generated Worker + local D1 + frontend on `127.0.0.1` via the orchestrator runner, embeds it in an iframe with Start/Stop/Restart/Reload, Open-in-new-tab and runner logs. |
| **Designs** | Four UI directions with live thumbnails, colour hints, inspiration links, and full-page desktop/mobile previews. |
| **Config** | Lives in the **Project menu**. AI-proposed environment keys per block; add, edit, remove. Values are never stored. |
| **Tests** | You own the test intent. AI can draft project-specific cases (MCP `set_tests`) from the blueprint/model — no generic defaults — and you edit, add or remove them in the Project menu. Choose on-demand / every-deploy pipeline and see tests as status-dot blocks in the graph. Changing tests flips code to **Code not aligned** so `/code` updates `app/tests/*.test.mjs`. **App tests** runs the generated app’s real `app/tests/*.test.mjs` with `node --test` against the Worker + local D1 and shows per-test pass/fail + output. |
| **Docs** | The AI writes a doc for every research pass, direction choice, retune, design switch, config/test/interface change — committed with every snapshot and used as chat context. |
| **History** | Git-style snapshot history for every blueprint change (restore any snapshot), plus a real git repo inside each portable workspace where the orchestrator auto-commits initial setup, AI Co-op runs, `/code` updates and deploys. |
| **Side-by-side agents (MCP)** | Bring your own coding agent (OpenCode or any MCP-capable harness) and keep full control of stack and architecture. Start a workspace from a terminal with `npm run taraskit -- new "My app"`; it creates the portable workspace with `opencode.jsonc`, generic `.mcp.json`, `AGENTS.md` + blueprint, and Studio discovers it automatically. `npm run taraskit -- code [projectId]` scaffolds the whole app from the terminal. **Project menu → Copy MCP snippet** copies the `taraskit` server config with `TARASKIT_PROJECT_FILE`. Studio debounces its blueprint to the workspace and watches the workspace for external changes: MCP edits to the blueprint update blocks/design live (and flip code status to **Code not aligned** if needed); external writes to `app/` + `code-map.json` refresh the manifest and show **View code**; shared history (`.taraskit/history.jsonl`) and test results (`.taraskit/tests.json`) sync both ways. |
| **Block → code map** | `app/code-map.json` (written by the builder or scripted fallback) maps each block id to file + 1-based line ranges across the generated app. When code is aligned, the block inspector shows **Code lives in …** and **View code** jumps to the **App code** tab with that block's locations and highlighted lines. The app is still scaffolded as one project — the map is metadata only. |
| **Blueprint vs app code** | The editor and block inspector call `taraskit.tsr` what it is — the **program blueprint**. A single header status button shows **Code not generated** / **Scaffolding code…** / **View code** / **Code not aligned** / **Code generation failed** and opens the code view. App code is updated as one whole project with `/code` — never per block and never from scratch; your unrelated files and edits are kept. Once generated, the editor has **Blueprint** / **App code** tabs, a file browser and misalignment details (changed lines, areas, impacted block chips). Preview offers **Blueprint preview** and **Live app** (real runner). |
| **AI Co-op** | Your developer authoring surface: header **AI Co-op** opens a terminal-style drawer (dockable bottom panel; expand to a movable/resizable window). Slash-command autocomplete as you type `/` (Tab/Enter to complete, arrows to move), plus a searchable **model picker** for `/models` (arrow keys/Enter or click). Developer block authoring commands (`/add`, `/move`, `/role`, `/port`, `/unport`, `/remove`, `/code`, `/blocks`, `/validate`, `/context`, `/commit`) + OpenCode slash commands (`/help`, `/new`, `/sessions`, `/status`, `/models [provider/model]`, `/agents [name]`, `/btw <q>`, `/init`, `/mcps`, `/skills`, `/compact`, `/copy`, `/export`, `/clear`, `/exit`; TUI-only ones are listed in `/help`). Shows the thinking stream, accepts pasted/dropped files, images and URLs, and has a metrics bar: model, agent, tokens, cache, cost, context, steps. |
| **Attachments** | Add images/documents in the Project Brief or the chat; design reference images live in the brief’s UI design section. |
| **Interfaces** | UI / REST API / MCP / Messages are interface blocks with in/out ports and inspectable properties. The agent infers the needed interfaces from the brief; API and MCP can also be added from the palette. |

## Layout controls

- **Studio 3001 layout:** compact top bar (project switch popover with branch/search/projects/New project/Open project…/MCP snippet/Export/Reset, Tests / Code / AI Co-op chips, ⌘K), left block rail with block flyout, quiet program-graph canvas with floating inspector + Tune pill, AI Co-op prompt bar, and a right deck with tool rail (Preview, Designs, Tests, Code, Docs, History, Production plan, Project Brief, Config). The old Project dropdown is gone — tools live in the deck rail/palette and projects in the project switch popover. All existing block details, View code / View in blueprint, live app runner and tests stay in place. `⌘K`/`Ctrl K` opens the command palette; `?` shows shortcuts.
- The right side keeps **Preview, Designs** tabs inside the deck (the stage has its own sage surface colour, distinct from the dark builder).
- **Project menu** (top right) holds **Project Brief**, Config, Tests, Docs, History, Production plan, Open in editor, the Projects list, **New project**, Export and Reset — all standalone windows that open even when the right side is collapsed.
- Code lives per block: select a block to inspect its generated code and ports, or use **Open in editor** for the whole project.
- Drag the **⇔ / ⇕ grips** to resize: builder vs stage, palette width, tuning bench.
- Double-click a grip to reset that section.
- Double-click a section header to collapse/expand it (palette, graph, tuning bench, stage).
- **Focus** (in the graph header) collapses everything except the program graph; press it again to bring the studio back.
- **Full screen** on the graph header opens the program graph as an overlay.
- The editor shows a git-style gutter: green marks committed lines, orange marks uncommitted ones.

## Project layout

```
src/
  components/   UI: workbench, stage, inspector, designs, tests, history, Co-op, Project Brief
  data/         blocks registry (kinds, ports, modifiers), brief presets and shared config
  lib/          closure, research, compile, strategy, designs, runtime, tests, history, projects,
                assistant, coop, orchestrator client
  types.ts      shared types
orchestrator/   local Node/TS orchestrator (port 4317): per-project sessions, SSE, OpenCode mode
taraskit-mcp/    MCP server exposing the 13 contract tools to OpenCode agents
.opencode/      Block Reference skill + TarasKit OpenCode agents (researcher/architect/tuner/builder/tester/coop)
packages/       taraskit-schema Phase 0 draft contract (not imported by the app yet)
docs/           index, project log, OpenCode integration plan
scripts/        screenshot + exploratory Playwright scripts (dev-only)
```

`npm run build` is the quickest health check: it runs `tsc --noEmit` before bundling.

## Tests

```bash
npm run test:e2e
```

Runs twenty-one Playwright specs against the dev server (UI-only stage + block groups, project menu, test signals, block ports + code, double-click collapse, interfaces from palette, AI Co-op commands/authoring/natural language/attachments/autocomplete + `/code`, attachments/config, custom test cases, new project + brief, project windows while the stage is collapsed, direction slider 0–5 + direct compile, brief UI design references + profile reading, distinct design directions, header/editor/preview code status). It reuses an already-running dev server on :5173 and launches system Chrome. Tests abort requests to `http://127.0.0.1:4317/**`, so they always exercise the offline scripted engine even if the orchestrator is running.
