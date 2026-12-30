# TarasKit Studio — Guide

One place to understand **TarasKit Studio**, the visual client for **TarasKit** — an
open-source, developer-first programming flow for building complex apps with AI without
giving up control.

## Open source vs Studio

| Layer | What it is |
|---|---|
| **TarasKit** (open source) | The open workspace + blueprint format, schema, CLI, MCP server, orchestrator and agents. A portable folder you can commit, inspect and drive from any MCP-capable tool. |
| **TarasKit Studio** | One visual client for TarasKit (the UI in this repo). It reads and writes the same workspace and blueprint; you can also work without it via the CLI or another agent. |

**What TarasKit is:** a control plane for developers — senior engineers who want to protect
architecture and move faster, and juniors who want to learn system design by building it.
You author and steer the blueprint — blocks, system boundaries, App Model, constraints,
design direction, tests, config and tuning. The blueprint makes architecture visible:
change one piece and see what it affects. AI moves fast inside that blueprint, can explain
or propose next steps, and the compiler turns it into a plan; `/code` updates the real app
in place; every change stays visible, aligned, testable, reversible and yours.

**What TarasKit is not:** another prompt-to-app generator. A brief is just the seed that
starts a blueprint. The point is the flow: **engineer-owned architecture + AI speed +
compiler discipline**. Use the built-in AI Co-op or bring your own MCP agent — the
blueprint is the shared contract.

---

## Part 0 — Quick start

### Requirements
- Node 22+ (the generated-app runner and tests use `node:sqlite` / `node --test`)
- npm
- Optional: the `opencode` CLI on `PATH` for real AI agents (without it Studio runs a
  deterministic scripted engine)
- Optional: `wrangler` (logged in or `CLOUDFLARE_API_TOKEN`) for Workers deploy/share
- Tests use system Chrome at `/usr/bin/google-chrome`

### Run Studio (offline / scripted, zero setup)
```bash
cd /home/rasha/tessera
npm install
npm run dev
```
Open **http://localhost:5173**.

To get a single self-contained file:
```bash
npm run build   # type-checks, bundles, inlines JS/CSS/fonts into dist/index.html
```
Double-click `dist/index.html` (works from `file://`) or `npm run preview` (port 4173).

### Run with real AI (optional)
```bash
# once, or after changing taraskit-mcp/
cd /home/rasha/tessera/taraskit-mcp && npm install && npm run build

# terminal 1 — local AI backbone (opencode mode when `opencode` is on PATH)
cd /home/rasha/tessera/orchestrator && npm install && npm run dev

# terminal 2 — Studio
cd /home/rasha/tessera && npm run dev
```
- `GET http://127.0.0.1:4317/health` shows `mode: "opencode"` or `"scripted"`.
- Force offline mode: `TARASKIT_OPENCODE=off npm run dev` inside `orchestrator/`.
- Studio automatically falls back to its scripted engine if the orchestrator is not running.

### Your first blueprint → app
1. Open Studio → click the project switch (top-left) → **New project**.
2. **Seed** the **Project Brief** (the starting point, not the product):
   - **App name** (optional — leave blank to use the generated project ID)
   - **What should it do?** / **What problem does it solve?** / **Who is it for?**
   - **Directions** slider (0 = compile straight from the brief)
   - Optional context files, inspiration links and UI reference images
3. Click **Commit brief** to create the first blueprint.
   - Offline: the scripted engine compiles blocks, preview, designs and docs immediately.
   - With orchestrator + OpenCode: Studio shows a working skeleton while the `taraskit-coop`
     agent proposes the AppSpec, blocks, model, design directions and tests via MCP.
4. **Shape it like an engineer** (start small, grow as you learn): inspect/edit blocks, add system connections and constraints,
   adjust the App Model, tuning bars, tests and design direction in Studio or through AI Co-op
   (or your own MCP agent). You own the blueprint; AI edits go through validated tools.
5. Run `/code` in AI Co-op. The builder updates the whole app in `app/` in place.
6. Open **Preview → Live app → Start app** to run the generated Worker + D1 + frontend.
7. Open **Tests → App tests → Run** to execute the generated `app/tests/*.test.mjs`.
8. In **Preview → Live app → Share**, deploy to Cloudflare Workers (needs wrangler login).

### Create a project from the terminal
```bash
cd /home/rasha/tessera
npm run taraskit -- new "Tool Library" --brief examples/tool-library/brief.json
# optional: --name "Custom name"
npm run taraskit -- list
npm run taraskit -- code <projectId>
```
By default `taraskit new` creates a portable workspace folder in the current directory
(`./<slug>/`, with its own git repo). Pass `--dir <path>` for another location or
`--library` to create it under `~/.taraskit/projects/<projectId>/`. The orchestrator records
workspace paths in `~/.taraskit/workspaces.json`; Studio discovers them automatically, and
**Open project… → Open workspace folder** opens any existing workspace path on disk. See
`examples/tool-library/README.md` for the full command-line OpenCode flow.

---

## Part 1 — The mental model

TarasKit is a **programming flow**, not an app generator. You own the blueprint; AI works
inside it; the compiler keeps everyone honest.

TarasKit has one source of truth: the **contract** (also called the **blueprint**).

```
Brief seed + developer edits + AI proposals
              │
              ▼
     Contract  (.taraskit/project.json)   ← the blueprint
              │
     deterministic compiler (src/lib/)
              ├─► CompiledProgram: blocks, ports, system graph, App Model
              ├─► Strategy: runtime target, architecture, data plan, config keys
              ├─► Design directions + previews
              ├─► Test intent (tests.cases)
              └─► taraskit.tsr blueprint source
              │
     /code (taraskit-builder or scripted fallback)
              ▼
     Generated app (app/) + manifest (.taraskit/code.json)
              │
              ├─► Live runner (Worker + D1 + frontend)
              ├─► App tests (node --test)
              ├─► Health strip (aligned / boot / schema / tests / orphans / git)
              └─► Workers deploy/share
```

Three rules explain most of the system:

1. **You own the blueprint; LLM proposes, compiler disposes.** Agents edit the contract through
   validated MCP tools; you shape it in Studio or via Co-op/MCP; the deterministic compiler
   turns it into blocks, strategy, design, tests and blueprint code.
2. **One whole-project scaffold, never per block.** `/code` updates `app/` in place, preserves
   unrelated work, and only edits what changed. `app/code-map.json` maps blocks to files/lines
   as metadata only.
3. **Alignment is one fingerprint.** The manifest stores the contract hash it was generated
   from. If the blueprint's hash moves on, Studio shows **Code not aligned** and tells you what
   changed and which blocks are impacted; `/code` aligns it again.

---

## Part 2 — Components (short series)

### 2.1 Studio UI (`src/`)
React 19 + TypeScript + Vite. Persists project/layout/history in `localStorage`; talks only
to the local orchestrator (and falls back to the scripted engine).

| Area | What it is |
|---|---|
| **Top bar** (`Header.tsx`) | Project switch popover (search, projects, New project, Open project…, Copy MCP snippet, Export .tsr, Reset program), Tests / Code / AI Co-op chips, engine pill, ⌘K command palette. |
| **Block rail + flyout** (`Palette.tsx`) | Left rail with blocks by group (Interfaces, Core loop, Modifiers). Flyout can be pinned in-flow on the left so it never covers the graph. |
| **Canvas** (`ProgramCanvas.tsx`, `SystemGraph.tsx`) | Compiled program graph: closure blocks, modifiers, system blocks/connections/constraints, test nodes. Click a block → floating **Inspector**. |
| **Inspector** (`Inspector.tsx`) | Block details, typed ports, runtime/hosting overrides, model sections, generated blueprint snippet, **View code** / **View in blueprint**. |
| **Tuning bench** (`TuningBench.tsx`) | Eight bars (performance, speed, reliability, concurrency, cost, security, observability, consistency). Changing bars retunes blocks, code, strategy, config and tests. |
| **AI Co-op** (`CoopTerminal.tsx`) | Developer authoring surface: bottom prompt bar/drawer (expandable). Slash autocomplete, model picker, thinking stream, metrics bar, attachments. TarasKit commands run locally; OpenCode commands go through the orchestrator. |
| **Right deck** (`Stage.tsx`) | Tool rail toggles the deck for every tool: Preview, Designs, Tests, Code, Docs, History, Production plan, Project Brief, Config. |
| **Preview** | **Blueprint preview** (design prototype before code exists) and **Live app** (iframe of the real generated app). When code is aligned and the runner is running, Blueprint preview shows the same real app 1:1; Designs' selected direction also previews the running app. Shows app health strip and deploy/share controls. |
| **Designs** (`Designs.tsx`, `PrototypeApp.tsx`) | Four distinct directions with palettes/layouts and project-specific clickable prototypes. Selection is explicit. |
| **Project editor** (`CodeView.tsx`) | Blueprint (`taraskit.tsr`) and **App code** file browser, status banner, misalignment details (changed lines, areas, impacted block chips), block highlight ranges. |
| **Tests** (`TestDesigner.tsx`) | Test cases (intent), pipeline mode, **App tests** card (real `app/tests/*.test.mjs` results). |
| **Project Brief** (`ProjectBrief.tsx`) | Seed for the blueprint: optional app name + brief fields + direction count + context + UI design references. Locked after first commit; later steering goes through blocks, Co-op/MCP and tuning. |
| **Docs / History / Production plan / Config** | AI docs, git-style snapshot history + restore, strategy/runbook, env config keys. |

Layout: Studio 3001 shell — compact top bar, quiet canvas, floating inspector, right deck.
Shortcuts: `⌘K`/`Ctrl K` palette, `?` sheet, `G` Studio guide, `P` Preview, `D` Designs, `T` Tests, `C` Code,
`H` History, `B` Brief, `A` blocks flyout, `Esc` closes the top layer.

In-app **Studio guide** (`src/components/StudioGuide.tsx`): book icon in the left rail above the
keyboard shortcut button (or press `G`) opens a dark one-topic-at-a-time guide with short
steps, callouts, copyable commands and Back/Next navigation — ADHD-friendly plain English.

### 2.2 Deterministic engines (`src/lib/`)
Everything here is pure/deterministic and runs offline:

| Module | Responsibility |
|---|---|
| `closure.ts` | Per-app core closure: which blocks the brief needs (interfaces for its audiences + Logic + Store). |
| `research.ts`, `templates.ts` | Scripted research directions from brief/problem/audience. |
| `compile.ts` | Compiles spec + blocks + overrides + connections + constraints + model + tuning into `CompiledProgram` and `taraskit.tsr`. |
| `strategy.ts` | Runtime facts and target (`resolveRuntimeFacts` / `targetForFacts`), architecture, data plan, telemetry, config keys, production plan. System blocks are the single source of truth for SQLite/D1 vs PostgreSQL. |
| `system.ts` | System block inference, helpers and `validateSystem` contradiction checks. |
| `model.ts` | App Model schema/normalize/derive/validate (entities, flows, views, roles, jobs, integrations). |
| `runtime.ts` | Shared processing path used by blueprint preview and tests. |
| `modelRuntime.ts` | Interpreter for model entities/flows/roles/jobs used by `ModelPreview`. |
| `tests.ts` | Test definitions/execution helpers and model test cases. |
| `designs.ts` | Scripted design directions, reference profiles/cues, normalization. |
| `code.ts` | Contract fingerprint, `summarizeContractChanges`, manifest/status types. |
| `alignment.ts` | `buildMisalignmentView`: maps changed contract areas → impacted blocks. |
| `config.ts`, `docs.ts`, `history.ts`, `assistant.ts`, `coop.ts`, `projects.ts`, `attachments.ts` | Config generation, AI docs, local history simulation, scripted chat, Co-op command parsing, saved projects registry, attachments. |
| `orchestrator.ts`, `runner.ts`, `workspace.ts` | HTTP/SSE client, runner/health/deploy client, workspace contract ↔ snapshot conversion. |

### 2.3 Contract & schema (`packages/taraskit-schema/`)
The contract (`TarasKitProject`, schema `0.2.0`, legacy `0.1.0` accepted) is what agents and
Studio edit:

- `brief`: `{ name?, idea, problem, audience, directionCount }`
- `app`: `AppSpec` — title, copy, items, form fields, storage/processing/io/output, theme
- `blocks`: `custom` system/custom blocks, `overrides`, `enabled` optional blocks, `removed`,
  `connections`, `constraints`, `model` (App Model)
- `tuning`: 8 sliders
- `design`: `designId`, `hints`, `directions`, `references`
- `config`: env keys (values never stored)
- `tests`: `cases` + `runMode`
- `context`: attachments + links

The schema package is the validation authority (zod + JSON Schema). `taraskit-mcp` validates
against it; the Studio normalizes old/partial contracts on load.

### 2.4 MCP server (`taraskit-mcp/`)
A stdio MCP server exposing validated contract tools to any MCP-capable agent (OpenCode or an
external harness). Pointed at a workspace via `TARASKIT_PROJECT_FILE`.

Tools: `get_project`, `get_spec`, `get_changes`, `update_app`, `set_model`, `set_tests`,
`set_design_directions`, `list_blocks`, `add_block`, `update_block`, `add_modifier`,
`remove_block`, `connect_blocks`, `remove_connection`, `add_constraint`, `remove_constraint`,
`set_runtime`, `validate`, `compile`, `run_tests`, `commit_snapshot`.

It writes `.taraskit/project.json` (and `history.jsonl` / `tests.json` for commits/runs), so
Studio and external agents share the same files.

### 2.5 Orchestrator (`orchestrator/`)
Local Node/TypeScript service on `http://127.0.0.1:4317`:

- **Per-project sessions + workspaces** (`~/.taraskit/projects/<projectId>/`).
- **SSE event stream** per project: `input`, `thinking`, `output`, `success`, `error`, `info`,
  `contract`, `metrics`, `code`, `history`, `tests`.
- **OpenCode mode**: spawns `opencode run --agent taraskit-coop --format json` in the project
  workspace, parses metrics, persists session id/events.
- **Contract sync + watcher**: Studio debounces blueprint pushes (`PUT /contract`); the watcher
  polls the workspace (`TARASKIT_WATCH_MS`, default 1500ms) for external contract/code/history/
  test edits and emits events to Studio. External `app/` edits are debounced 2.5s before
  refreshing the manifest.
- **Codegen job**: `POST /api/projects/:id/code` runs `taraskit-builder` (or scripted fallback),
  writes `app/` + `.taraskit/code.json`, records `.taraskit/aligned-contract.json`.
- **Runner + app tests + health + deploy** (see 2.6).
- **Concurrency safety**: `.taraskit/write.lock` + live OpenCode process detection prevents two
  writers in one workspace; busy requests return 409; active children are killed on shutdown.
- **Workspace git**: each workspace is its own git repo; initial commit on first contract write,
  auto-commit after Co-op runs, codegen and partial timeout progress.

### 2.6 Runner, app tests, health, deploy
- **Runner** (`orchestrator/runner.mjs` + `/api/projects/:id/run`): imports the generated Worker,
  serves the generated frontend, proxies `/api/*` to `worker.fetch`, provides local D1 via the
  generated `local-d1.js` (schema applied), in-memory KV/R2/Queues shims, binds `127.0.0.1` on a
  free port. `POST /run` actions: `start`, `stop`, `restart`.
- **Flexible run config** (`app/run.json`):
  ```json
  {
    "mode": "node | command | wrangler",
    "worker": "backend/worker.js",
    "frontend": "frontend",
    "schema": "database/schema.sql",
    "localD1": "backend/local-d1.js",
    "command": "npm run dev",
    "env": { "KEY": "value" }
  }
  ```
  Without it the orchestrator auto-detects Worker/frontend/schema/local D1; if there is no
  Worker entry and `package.json` has `start`/`dev`/`serve`, it runs that command in command
  mode; `wrangler` mode uses `wrangler dev` when installed.
- **App tests** (`POST /api/projects/:id/run/tests`): runs `app/tests/*.test.mjs` (or
  `package.json` test script) with `node --test --test-reporter=junit`, parses per-test
  pass/fail/skipped + failure detail, stores `.taraskit/app-tests.json`.
- **Health strip** (`GET /api/projects/:id/health`): aligned (fingerprint vs manifest), drift
  (code-only edits since the aligned baseline — amber `Code drift: N` chip), boot
  (runner status + probe), schema (present / missing / not-required), tests (last run),
  orphans (files not owned by any block), git (clean/dirty/no-repo + last commit). Shown as
  chips at the top of Preview.
- **Code drift** (code edited, blueprint unchanged): the manifest stores `appHash` +
  `baselineFiles`; the watcher records `codeOnlyEdits` and keeps the baseline. The header
  shows amber `Code drift · N`, the Code view lists changed files with **Accept code as
  baseline** (`POST /api/projects/:id/drift`), and `/code` prompts warn to preserve or
  reconcile those edits. Blueprint alignment stays `aligned` until the blueprint itself changes.
- **Deploy/share** (`GET/POST/DELETE /api/projects/:id/deploy`): requires aligned code and
  `wrangler` installed + signed in; deploys with stable name `taraskit-<slug>-<id>`, records
  `.taraskit/deploy.json`, returns the public `*.workers.dev` URL. Preview shows Share link /
  Copy / Remove, or a clear error if wrangler/auth is missing.
- **Using the Wrangler runner as a developer**:
  - Install wrangler (`npm i -g wrangler`, or set `TARASKIT_WRANGLER_BIN=/path/to/wrangler`).
  - Keep the app's `wrangler.jsonc` (builder writes it for complex apps) with `main`,
    `assets`, D1/KV/R2/Queue bindings and `vars`.
  - In the workspace create `app/run.json`:
    ```json
    { "mode": "wrangler" }
    ```
    (or set `TARASKIT_RUNNER_MODE=wrangler` in the orchestrator environment to force it for all
    projects). Without `run.json`, the runner defaults to the Node harness.
  - Studio **Config** keys are app env keys: they are passed to the runner. In `wrangler` mode
    non-empty values become `--var KEY:VALUE` flags; secrets should be real Cloudflare secrets
    (`wrangler secret put KEY`) or `.dev.vars` for local dev. `app/run.json` also accepts
    `env: { "KEY": "value" }` for non-secret local overrides.
  - Start via **Preview → Live app → Start app**; the runner runs
    `wrangler dev --port <free> --ip 127.0.0.1 --config <wranglerRel> --var …` and waits for
    the app to answer on `127.0.0.1`.

### 2.7 OpenCode agents + Block Reference (`.opencode/`)

Workspaces set `default_agent: taraskit-coop` in `opencode.jsonc`, so `opencode` inside a workspace starts as the Co-op agent; slash commands `/code`, `/validate`, `/compile`, `/tests`, `/blocks`, `/context`, `/commit` are configured there too. `AGENTS.md` carries the same Co-op rules for any other MCP-capable client.
- `taraskit-coop` — primary developer conversation agent (brief setup, system/model edits,
  design pass, tests, `/code` intent).
- `taraskit-architect` — designs blocks/system/model from the brief.
- `taraskit-designer` — reference analysis → four distinct directions with prototypes.
- `taraskit-builder` — the only agent that writes app code; updates `app/` in place.
- `taraskit-tester` — project-specific tests via `set_tests`.
- `taraskit-tuner`, `taraskit-researcher` — tuning and research passes.
- `skills/block-reference/SKILL.md` — the Block Reference (language guide agents load first).

### 2.8 Workspace layout
Each project is a portable workspace folder (default `./<slug>/` from `taraskit new`, or
anywhere on disk via `--dir` / Open workspace folder; `--library` uses
`~/.taraskit/projects/<projectId>/`). Registered paths live in
`~/.taraskit/workspaces.json` (`TARASKIT_WORKSPACE_ROOT` / `TARASKIT_WORKSPACE_REGISTRY`
override the library root and registry).

```
.taraskit/
  project.json            contract / blueprint (shared source of truth)
  coop-session.json       OpenCode session id, metrics, events (ephemeral)
  code.json               code manifest: status, contractHash, files, blockMap, modelMap, orphans
  aligned-contract.json   last contract the code was aligned to (for diffs)
  app-tests.json          last generated-app test run
  deploy.json             last Workers deploy/share state
  history.jsonl           shared commit log
  tests.json              shared blueprint test results
  write.lock              concurrent-writer lock (ephemeral)
app/                      generated app files (frontend/backend/database/shared/tests…)
  code-map.json           block id → file + 1-based line ranges (metadata only)
opencode.jsonc            OpenCode config registering taraskit-mcp for this workspace
.mcp.json                 generic MCP config for other harnesses
AGENTS.md                 workspace guide
.opencode → repo .opencode (agents + Block Reference)
.git/                     per-project git repo
```

Studio browser state: `taraskit:project:v1` (working snapshot), `taraskit:projects:v1`
(saved projects), `taraskit:layout:v1`, `taraskit:history:v1`, `taraskit:coop:v1:<id>` (Co-op log),
`taraskit:coop-window:v1`.

---

## Part 3 — What happens in the background

### 3.1 New project → brief seed → blueprint
1. **New project** creates a blank snapshot (`spec.title` empty, empty tests, `setupStatus:
   none`) and opens **Project Brief**. No placeholder graph/UI/tests are shown.
2. The brief is the **seed** (idea, problem, audience, optional app name, context and design
   references). App name becomes `brief.name` + `app.title`; otherwise the project ID is used.
3. **Commit brief** starts the blueprint:
   - **Offline / scripted orchestrator**: runs `runResearch`, compiles the first option,
     infers system blocks for complex briefs (`inferSystem`), sets `setupStatus: working`
     briefly (blurred skeleton), then reveals the real graph/UI with **empty tests**.
   - **OpenCode mode**: Studio marks `briefCommitted`, `setupStatus: working`, pushes the
     contract (brief + app name) to the workspace, and sends the setup prompt to
     `taraskit-coop` via `POST /coop`. The agent uses MCP tools to replace the draft AppSpec,
     add system blocks/connections/constraints, write `blocks.model`, author four design
     directions with prototypes (`set_design_directions`), write project-specific tests
     (`set_tests`), then `validate` + `compile`. Studio streams thinking steps into the
     working skeleton and applies the workspace contract when done (or shows error + Retry).
4. Studio saves the project snapshot + registry entry; the workspace git repo gets its
   initial commit on first contract write.
5. From here **you are in control**: change blocks, system connections/constraints, App
   Model, tuning, tests, design and config directly in Studio or through AI Co-op / MCP.
   AI works inside the blueprint — it does not replace your architecture decisions.

### 3.2 Blueprint sync (Studio ↔ workspace ↔ external agents)
- Studio debounces `buildContract()` → `PUT /api/projects/:id/contract` (~600ms) whenever the
  blueprint changes (paused while setup is working).
- On connect/project switch Studio fetches the workspace contract; if it differs from local
  state it adopts it (guarded so in-flight edits aren't overwritten).
- External agent edits `.taraskit/project.json` via MCP → orchestrator watcher emits `contract`
  → Studio applies it live. Contract connections/constraints are reset to what the contract
  says (empty when absent), never stale local values.
- External edits to `app/` → watcher debounces 2.5s, recomputes manifest (`agent:
  'external-agent'`) + block/model maps and emits `code`.

### 3.3 Blueprint compile & alignment
- Every blueprint edit recomputes `contractFingerprint(buildContract())` (canonical hash of
  brief name, app, blocks/custom/overrides/connections/constraints/model, tuning, design,
  config, tests, context).
- If the manifest's `contractHash` differs → **Code not aligned**. `GET /code` returns
  `changes = summarizeContractChanges(alignedContract, currentContract)`; Studio maps changed
  areas to impacted blocks (`buildMisalignmentView`) so the Code view shows changed lines,
  areas and clickable block chips that jump to the block's generated code.
- Changing any blueprint, design, test, tuning or config area flips alignment; code-only edits
  are preserved but not reflected back into the blueprint.

### 3.4 `/code` — blueprint → generated app
1. Studio/CLI calls `POST /api/projects/:id/code` (optionally with an instruction like `/code add
   a waitlist`). The orchestrator acquires the workspace write lock.
2. Reads the contract + `app/` existing files; computes change summary vs
   `.taraskit/aligned-contract.json` and likely files for changed blocks.
3. **Builder prompt** (`buildBuilderPrompt`) includes: full contract, selected design direction
   (+ prototype), existing-files rules (incremental, never delete/rewrite unrelated work),
   changed-areas focus, App Model rules (entities → D1 tables + `db.js`; flows/roles/jobs/views/
   integrations), target rules (Workers + D1/KV/R2/Queues; SQLite vs PostgreSQL from the store
   block), tests intent (`tests.cases` → `app/tests/*.test.mjs`), code-map ownership rules, and
   optional `app/run.json`/deploy guidance.
4. `taraskit-builder` (or scripted fallback) writes files under `app/` in stages. Every code
   file is owned by a block in `app/code-map.json` (modifier files map to modifier ids; only
   README/deploy config are project-level). `modelMap` derives model-node locations.
5. Orchestrator writes `.taraskit/code.json` (`status: ready`, `contractHash`, files, blockMap,
   modelMap, orphanFiles), updates `.taraskit/aligned-contract.json`, emits `code`, commits the
   workspace git repo, and releases the lock.
6. On timeout with partial files: files are kept, manifest does not advance the aligned hash
   (stays **Code not aligned** so `/code` resumes in place).

### 3.5 Live app run, app tests, health
- **Live app**: Preview → Live app → Start → `POST /run` picks targets (`run.json` or
  auto-detect), spawns the runner (`node` harness, `command`, or `wrangler`), waits for health,
  returns a local URL; Studio embeds it in an iframe with logs and Start/Stop/Restart/Reload.
- **App tests**: Tests → App tests → Run → `POST /run/tests` executes `node --test` against the
  generated app and stores results in `.taraskit/app-tests.json`.
- **Health strip**: Preview polls `GET /health` every 2s → aligned/drift/boot/schema/tests/orphans/git.

### 3.6 Deploy / share (generated app → Cloudflare Workers)
- Preview → Live app → **Share** → `POST /deploy` checks code aligned, finds wrangler config
  (or synthesizes `.taraskit/deploy-wrangler.jsonc` from worker + frontend), verifies
  `wrangler whoami`, runs `wrangler deploy --name taraskit-<slug>-<id> --config …`, parses the
  `*.workers.dev` URL, saves `.taraskit/deploy.json` + git commit. Remove runs `wrangler delete`.
- Manual deploy from a workspace:
  ```bash
  cd ~/.taraskit/projects/<projectId>/app
  wrangler deploy --name taraskit-my-app-ab12 --config backend/wrangler.jsonc
  ```
  For D1 apps apply the schema first (`wrangler d1 execute <db> --remote --file=database/schema.sql`)
  and set real secrets with `wrangler secret put KEY`.
- Deploying **Studio itself** to Workers: only the static `dist/index.html` can run on Workers
  static assets (`wrangler deploy` with `assets.directory = "dist"` or `wrangler pages deploy dist`).
  The orchestrator, runner, codegen and MCP need a local Node process, so the MVP distribution
  is local (`npx taraskit studio`) and generated apps are deployed to Workers.

### 3.7 Git in workspaces
Each project workspace is a standalone git repo:
- initial commit `chore: initial TarasKit workspace + brief` on first contract write
- auto-commits after AI Co-op runs, `/code` builder runs, partial timeout progress, deploy
- `.gitignore` excludes ephemeral session/lock/app-test/env files

---

## Part 4 — Reference

### CLI (`scripts/taraskit.mjs`)
```bash
npm run taraskit -- new [name] [--name "App name"] [--idea "…"] [--problem "…"] [--audience "…"] [--brief path]
npm run taraskit -- list
npm run taraskit -- code [projectId] [--no-wait]
```
Base URL override: `TARASKIT_ORCHESTRATOR_URL` (default `http://127.0.0.1:4317`).

### Orchestrator API (default `http://127.0.0.1:4317`)
| Method + path | Purpose |
|---|---|
| `GET /health` | Service health, mode (`scripted`/`opencode`), workspace root, sessions |
| `GET /api/projects` | Workspace project scan (library root + registered workspace paths) |
| `POST /api/projects` | Create workspace project (`{ name?, idea?, problem?, audience?, contract?, projectId?, dir? }`) |
| `POST /api/workspaces/register` | Register/open an existing workspace folder by path (`{ dir }`) |
| `DELETE /api/projects/:id` | Delete project workspace (409 if busy) |
| `GET /api/projects/:id/events` | SSE stream |
| `GET/POST /api/projects/:id/coop` | Session info / send Co-op command |
| `GET/POST /api/projects/:id/reset` | Reset session events + OpenCode session |
| `GET/PUT /api/projects/:id/contract` | Read / write contract (PUT paused while busy) |
| `GET /api/projects/:id/models` | Available models + current |
| `GET /api/projects/:id/mcp` | MCP config + workspace paths |
| `GET/POST /api/projects/:id/history` | Shared `.taraskit/history.jsonl` |
| `GET/POST /api/projects/:id/tests` | Shared `.taraskit/tests.json` |
| `GET/POST /api/projects/:id/code` | Code state (+ changes) / run whole-project codegen |
| `GET/POST /api/projects/:id/run` | Runner state / start-stop-restart |
| `GET/POST /api/projects/:id/run/tests` | Last app test run / run app tests |
| `GET /api/projects/:id/health` | App health strip data (incl. `drift.files`) |
| `POST /api/projects/:id/drift` | Accept current `app/` as the new aligned baseline (clears code drift) |
| `GET/POST/DELETE /api/projects/:id/deploy` | Deploy state / deploy / remove deployment |
| `POST /api/design/reference` | Fetch an inspiration page's cues/profile |

### Environment variables (orchestrator)
`TARASKIT_ORCHESTRATOR_PORT` (4317), `TARASKIT_ORCHESTRATOR_HOST` (127.0.0.1),
`TARASKIT_STUDIO_ORIGIN` (http://localhost:5173), `TARASKIT_AGENT` (taraskit-coop),
`TARASKIT_MODEL`, `TARASKIT_OPENCODE=off`, `TARASKIT_WORKSPACE_ROOT`, `OPENCODE_BIN`,
`TARASKIT_RUN_TIMEOUT_MS` (240000), `TARASKIT_BUILD_TIMEOUT_MS` (600000 default / 900000 complex),
`TARASKIT_WATCH_MS` (1500), `TARASKIT_WRANGLER_BIN`, `TARASKIT_RUNNER_MODE` (`node|command|wrangler`).

### Commands
```bash
npm run dev          # Studio dev server (5173)
npm run build        # tsc --noEmit + vite build + inline dist/index.html
npm run preview      # serve build (4173)
npm run test:e2e     # Playwright suite (reuses running :5173; blocks orchestrator)
cd orchestrator && npm run dev
cd taraskit-mcp && npm run build
cd packages/taraskit-schema && npm run schema:json
```

---

## Part 5 — Troubleshooting

- **Studio shows old UI**: hard refresh (`Ctrl+Shift+R`) or restart `npm run dev`; rebuild for
  `dist/index.html`.
- **Brief commit did nothing / AI offline**: check `curl http://127.0.0.1:4317/health`; make
  sure `opencode` is on PATH and `taraskit-mcp/dist/server.js` is built. Without them Studio uses
  the scripted engine.
- **Code not aligned**: blueprint/design/tests/config changed after codegen — run `/code` in
  AI Co-op or `npm run taraskit -- code <id>`. Open the Code view to see changed areas and
  impacted blocks.
- **Live app won't start**: check Preview runner logs; verify `app/run.json` if present; ensure
  code is aligned. Command mode needs `package.json` start/dev or `run.json.command`.
- **App tests not found**: expected `app/tests/*.test.mjs` or a `package.json` test script.
- **Deploy says wrangler missing/not signed in**: `npm i -g wrangler && wrangler login` (or set
  `CLOUDFLARE_API_TOKEN`), then Share again.
- **Project is busy (409)**: another OpenCode agent or codegen run is active in that workspace;
  wait for it or stop it before editing/pushing.
- **Stale connections/constraints**: use MCP `remove_connection` / `remove_constraint` (or
  `all: true`) or edit the blueprint; Studio resets them to the contract on sync.

More detail: `docs/index.md` (routing table), `docs/project-log.md` (decisions/status),
`docs/opencode-integration-plan.md` (AI backbone plan), `orchestrator/README.md`,
`examples/tool-library/README.md`.
