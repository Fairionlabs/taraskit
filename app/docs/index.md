# Index — taraskit

Routing table: if a task mentions… → go to.

| Task mentions… | Go to |
|---|---|
| What TarasKit is / positioning (open-source developer-first flow for seniors + juniors; TarasKit Studio is one client) | `../README.md` (Why TarasKit + The flow), `docs/studio-guide.md` (Open source vs Studio) |
| How to run / build the prototype | `../README.md` |
| **Studio guide — quick start, components, background flows, reference** | `docs/studio-guide.md` |
| Open format — workspace layout + contract spec | `spec/README.md` |
| Examples to demo (simple → complex, Studio + CLI, control checkpoints) | `../examples/README.md` |
| Example project to try + command-line OpenCode build instructions | `../examples/tool-library/README.md` |
| Agent conventions, architecture map | `../AGENTS.md` |
| Current status, decisions, learnings | `docs/project-log.md` |
| Block language: kinds, typed ports, interfaces/loop/modifiers | `../src/data/blocks.ts` |
| Phase 0 schema draft (contract, JSON Schema, sample project) | `../packages/taraskit-schema/README.md` |
| Phase 1 Block Reference skill (agents load this) | `../.opencode/skills/block-reference/SKILL.md` |
| Phase 1 OpenCode agents (researcher/architect/tuner/builder/tester/coop) | `../.opencode/agents/` |
| Phase 1 local orchestrator (per-project sessions, SSE, OpenCode CLI mode) | `../orchestrator/README.md`, `../orchestrator/src/index.ts` |
| Studio ↔ orchestrator wiring (health, SSE, contract push, session restore) | `../src/lib/orchestrator.ts`, `../src/App.tsx` |
| `taraskit-mcp` contract tools / `opencode.jsonc` | `../taraskit-mcp/src/server.ts`, `../opencode.jsonc` |
| Per-project workspace state (`~/.taraskit/projects/<id>`) | `../orchestrator/README.md` |
| Per-app core closure (what blocks a brief needs) | `../src/lib/closure.ts` |
| Project Brief page (brief + optional UI design references) | `../src/components/ProjectBrief.tsx` |
| Projects registry / New project / project switch / Recent menu + Open project picker | `../src/lib/projects.ts`, `../src/App.tsx`, `../src/components/ProjectPicker.tsx`, `../src/components/Header.tsx` |
| Brief presets and research directions | `../src/data/templates.ts`, `../src/lib/research.ts` |
| Generated code / blocks | `../src/lib/compile.ts` |
| Architecture, data plan, telemetry, runbook | `../src/lib/strategy.ts` |
| UI designs, colour hints, inspiration links, reference cues, design directions | `../src/lib/designs.ts`, `../src/components/Designs.tsx`, `../src/components/PreviewApp.tsx` |
| Designer agent methodology (distinct directions, reference analysis) | `../.opencode/agents/taraskit-designer.md` |
| Co-op autocomplete + model picker | `../src/components/CoopTerminal.tsx`, `../src/lib/coop.ts` (`COOP_COMMANDS`) |
| AI Co-op build/plan mode (pill, Tab, `/plan` `/build`, read-only guards, session mode) | `../src/App.tsx` (`coopMode`), `../src/lib/coop.ts` (`CoopMode`, `MUTATING_VERBS`, `isMutatingVerb`), `../src/components/CoopTerminal.tsx`, `../src/lib/orchestrator.ts` (`setProjectMode`), `../orchestrator/src/index.ts` (`mode`, `/mode`, `taraskit-coop-plan`), `../.opencode/agents/taraskit-coop-plan.md` |
| AI Co-op terminal commands + polish (`/config`, `/tune`, inline mode prompt, statusline, Ctrl+L/Ctrl+C) | `../src/lib/coop.ts` (`config`/`tune` parse), `../src/App.tsx` (`case 'config'`, `case 'tune'`), `../src/components/CoopTerminal.tsx`, end of `../src/styles.css` |
| On-demand pseudocode in View code (offline heuristic, AI one-shot, cache, stale badge) | `../src/lib/pseudocode.ts`, `../src/components/CodeView.tsx`, `../orchestrator/src/index.ts` (`/pseudocode`, `.taraskit/pseudocode.json`), `../.opencode/agents/taraskit-pseudocoder.md`, `../tests/pseudocode.test.mjs` |
| Blueprint vs app code, `/code` scaffold command, header status (View code / Code not generated / Code not aligned), stale detection, app file viewer | `../src/components/CodeView.tsx`, `../src/components/Header.tsx`, `../src/lib/code.ts`, `../src/components/Stage.tsx` |
| Codegen job / builder wiring / app workspace + manifest | `../orchestrator/src/index.ts` (`/api/projects/:id/code`, `app/`, `.taraskit/code.json`), `../.opencode/agents/taraskit-builder.md` |
| Code-drift detection (code-only edits since aligned baseline) | `../orchestrator/src/index.ts` (`appSnapshot`, `codeDriftFiles`, `/drift`), `../src/lib/code.ts`, `../src/lib/orchestrator.ts` (`acceptCodeDrift`), `../src/components/Header.tsx`, `../src/components/CodeView.tsx`, `../src/components/Stage.tsx`, `../tests/code-drift.test.mjs` |
| Side-by-side MCP harness sync (workspace watcher, auto-push, `.mcp.json`, Copy MCP snippet, CLI project creation, shared history/tests) | `../orchestrator/src/index.ts` (`pollWorkspaceChanges`, `/api/projects`, `/api/projects/:id/mcp|history|tests`), `../src/App.tsx` (`fetchContract`, `workspaceSynced`, workspace project discovery, shared history/tests), `../src/lib/workspace.ts`, `../scripts/taraskit.mjs`, `../src/components/Header.tsx` |
| Block → files map (`code-map.json`, inspector View code + highlighted ranges) | `../src/lib/code.ts` (`CodeBlockLocation`), `../src/components/Inspector.tsx`, `../src/components/CodeView.tsx`, `../src/components/ProgramCanvas.tsx` |
| Brief-first setup state (brief-only → working fuzzy skeleton → ready; no placeholders) | `../src/App.tsx` (`setupStatus`), `../src/components/ProgramCanvas.tsx`, `../src/components/Stage.tsx`, `../src/components/TestDesigner.tsx` |
| Project-specific AI tests (`set_tests`), empty tests for new projects, test → code alignment | `../taraskit-mcp/src/server.ts` (`set_tests`), `../src/lib/tests.ts`, `../src/components/TestDesigner.tsx`, `../orchestrator/src/index.ts` |
| Per-project workspace git repo + auto-commits | `../orchestrator/src/index.ts` (`ensureGitWorkspace`, `gitCommitWorkspace`) |
| Studio 3001 shell layout (topbar chips, block rail + flyout, deck tool rail, command palette, shortcuts, tune pill) | `../src/App.tsx`, `../src/components/Header.tsx`, `../src/components/CommandPalette.tsx`, `../src/components/ShortcutSheet.tsx`, end of `../src/styles.css` |
| In-app Studio guide (ADHD-friendly docs overlay: book icon / G) | `../src/components/StudioGuide.tsx`, end of `../src/styles.css` |
| Concurrent writer protection (workspace write lock, orphan OpenCode cleanup, watcher debounce) | `../orchestrator/src/index.ts` (`acquireWriteLock`, `killActiveAgent`, watcher) |
| Live generated-app runner (start/stop/logs, local Worker + D1 + frontend, iframe preview) | `../orchestrator/runner.mjs`, `../orchestrator/src/index.ts` (`/run`), `../src/lib/runner.ts`, `../src/components/Stage.tsx` |
| Flexible run config (`app/run.json` mode node/command/wrangler, package.json start/dev, env) | `../orchestrator/src/index.ts` (`findRunnerTargets`, `wranglerBin`) |
| App health strip (aligned/boot/schema/tests/orphans/git) + Workers share/deploy | `../orchestrator/src/index.ts` (`computeAppHealth`, `runDeploy`, `/health`, `/deploy`), `../src/lib/runner.ts`, `../src/components/Stage.tsx` |
| Optional app name on new projects (brief field, CLI `--name`, ID fallback) | `../src/components/ProjectBrief.tsx`, `../src/App.tsx`, `../scripts/taraskit.mjs`, `../orchestrator/src/index.ts` |
| Generated app tests execution (`node --test` + JUnit parsing, Test window App tests section) | `../orchestrator/src/index.ts` (`/run/tests`, `runAppTests`), `../src/components/TestDesigner.tsx` |
| Preview runtime shared with tests | `../src/lib/runtime.ts` |
| Test cases and pipeline (Project menu) | `../src/lib/tests.ts`, `../src/components/TestDesigner.tsx` |
| AI docs folder | `../src/lib/docs.ts`, `../src/components/Docs.tsx` |
| Uploaded images/documents | `../src/lib/attachments.ts` |
| API / MCP output blocks | `../src/lib/compile.ts`, `../src/lib/blockDetails.ts` |
| Git-style snapshot history (Project menu) | `../src/lib/history.ts`, `../src/components/History.tsx` |
| History git-tree layout + scripted `git` command parser | `../src/lib/history.ts` (`buildGraph`, `runGitCommand`) |
| Per-component AI chat | `../src/lib/assistant.ts`, `../src/components/AiChat.tsx` |
| Dark project-tool theme (Tests/Docs/History/Plan) | end of `../src/styles.css` — "Project tool theme" section |
| Node tests (contract, compiler, model, UI, MCP, orchestrator, codegen, runner, CLI) | `../tests/*.test.mjs` (`npm test`), `../tests/ts-hooks.mjs`, `../tests/orchestrator-harness.mjs` |
| E2E tests | `../playwright.config.ts`, `../tests/e2e.spec.ts` |
| Self-contained build / file:// fix | `../scripts/inline-build.mjs` |
| Studio 3001 example UI (summonable deck, ⌘K palette, status chips, mock data) | `../designs/studio-3001/README.md`, `../designs/studio-3001/index.html` |
| Real AI backbone (OpenCode) integration plan | `docs/opencode-integration-plan.md` |

File map:

| Path | What | State |
|---|---|---|
| `README.md` | Run/build instructions + feature tour | Current |
| `LICENSE` | Apache-2.0 license (+ `NOTICE`) | Current |
| `AGENTS.md` | Agent conventions + architecture map | Current |
| `docs/index.md` | This routing table | Current |
| `docs/project-log.md` | Status board + decisions | Current |
| `docs/studio-guide.md` | Comprehensive Studio guide: quick start, components, background lifecycle, reference | Current |
| `spec/README.md` | Open format spec: workspace layout, contract format, compatibility rules | Current |
| `docs/opencode-integration-plan.md` | Plan: OpenCode backbone, block-aware MCP, sandboxed runs | Draft (Phase 1 implemented) |
| `index.html` | Vite entry (redirects to `dist/index.html` on `file://`) | Current |
| `vite.config.ts` | Vite config (relative base) | Current |
| `scripts/inline-build.mjs` | Inlines JS/CSS/fonts into `dist/index.html` | Current |
| `src/App.tsx` | Studio state machine and layout wiring | Current |
| `src/components/` | All UI components (incl. `ProjectBrief.tsx`, `CoopTerminal.tsx`) | Current |
| `src/data/blocks.ts` | Block language registry: kinds, audiences, typed ports, modifiers | Current |
| `src/lib/closure.ts` | Per-app computed core closure | Current |
| `src/lib/projects.ts` | Saved projects registry (new project / switch) | Current |
| `src/lib/orchestrator.ts` | Client for the local orchestrator (health, SSE, coop, contract, session, models, code, reference) | Current |
| `src/lib/code.ts` | App-code manifest/status types + contract fingerprint (stale detection) | Current |
| `src/lib/coop.ts` | AI Co-op command parser/validator | Current |
| `src/lib/` | Research, compile, strategy, designs, runtime, tests, history, assistant | Current |
| `orchestrator/` | Local orchestrator (port 4317): per-project sessions, SSE, OpenCode CLI mode | Current |
| `taraskit-mcp/` | MCP server exposing contract tools to OpenCode agents (incl. `set_design_directions`, `set_model`, `set_tests`, `remove_connection`, `remove_constraint`) | Current |
| `opencode.jsonc` | Registers `taraskit-mcp` for OpenCode | Current |
| `.opencode/` | Block Reference skill + TarasKit OpenCode agents | Current |
| `packages/taraskit-schema/` | Phase 0 draft contract package (not imported by the app) | Draft |
| `tests/e2e.spec.ts` | Playwright e2e suite (21 specs, orchestrator blocked) | Current |
| `tests/*.test.mjs` | Node test suite (`npm test`): contract, compiler, model, UI, MCP, orchestrator, codegen, runner, CLI | Current |
| `scripts/` | Screenshot + exploratory Playwright scripts (dev-only) | Current |
| `designs/studio-3001/` | Standalone example UI study for the developer studio (zero-build, mock data, open `index.html`) | Current |

Maintenance rule: new files get a row above; retired files get their rows updated.
