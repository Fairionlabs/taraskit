# Index — tessera

Routing table: if a task mentions… → go to.

| Task mentions… | Go to |
|---|---|
| How to run / build the prototype | `../README.md` |
| Agent conventions, architecture map | `../AGENTS.md` |
| Current status, decisions, learnings | `docs/project-log.md` |
| Block language: kinds, typed ports, interfaces/loop/modifiers | `../src/data/blocks.ts` |
| Phase 0 schema draft (contract, JSON Schema, sample project) | `../packages/tessera-schema/README.md` |
| Phase 1 Block Reference skill (agents load this) | `../.opencode/skills/block-reference/SKILL.md` |
| Phase 1 OpenCode agents (researcher/architect/tuner/builder/tester/coop) | `../.opencode/agents/` |
| Phase 1 local orchestrator (per-project sessions, SSE, OpenCode CLI mode) | `../orchestrator/README.md`, `../orchestrator/src/index.ts` |
| Studio ↔ orchestrator wiring (health, SSE, contract push, session restore) | `../src/lib/orchestrator.ts`, `../src/App.tsx` |
| `tessera-mcp` contract tools / `opencode.jsonc` | `../tessera-mcp/src/server.ts`, `../opencode.jsonc` |
| Per-project workspace state (`~/.tessera/projects/<id>`) | `../orchestrator/README.md` |
| Per-app core closure (what blocks a brief needs) | `../src/lib/closure.ts` |
| Project Brief page (brief + optional UI design references) | `../src/components/ProjectBrief.tsx` |
| Projects registry / New project / project switch | `../src/lib/projects.ts`, `../src/App.tsx` |
| Brief presets and research directions | `../src/data/templates.ts`, `../src/lib/research.ts` |
| Generated code / blocks | `../src/lib/compile.ts` |
| Architecture, data plan, telemetry, runbook | `../src/lib/strategy.ts` |
| UI designs, colour hints, inspiration links | `../src/lib/designs.ts`, `../src/components/Designs.tsx` |
| Preview runtime shared with tests | `../src/lib/runtime.ts` |
| Test cases and pipeline (Project menu) | `../src/lib/tests.ts`, `../src/components/TestDesigner.tsx` |
| AI docs folder | `../src/lib/docs.ts`, `../src/components/Docs.tsx` |
| Uploaded images/documents | `../src/lib/attachments.ts` |
| API / MCP output blocks | `../src/lib/compile.ts`, `../src/lib/blockDetails.ts` |
| Git-style snapshot history (Project menu) | `../src/lib/history.ts`, `../src/components/History.tsx` |
| History git-tree layout + scripted `git` command parser | `../src/lib/history.ts` (`buildGraph`, `runGitCommand`) |
| Per-component AI chat | `../src/lib/assistant.ts`, `../src/components/AiChat.tsx` |
| Dark project-tool theme (Tests/Docs/History/Plan) | end of `../src/styles.css` — "Project tool theme" section |
| E2E tests | `../playwright.config.ts`, `../tests/e2e.spec.ts` |
| Self-contained build / file:// fix | `../scripts/inline-build.mjs` |
| Real AI backbone (OpenCode) integration plan | `docs/opencode-integration-plan.md` |

File map:

| Path | What | State |
|---|---|---|
| `README.md` | Run/build instructions + feature tour | Current |
| `AGENTS.md` | Agent conventions + architecture map | Current |
| `docs/index.md` | This routing table | Current |
| `docs/project-log.md` | Status board + decisions | Current |
| `docs/opencode-integration-plan.md` | Plan: OpenCode backbone, block-aware MCP, sandboxed runs | Draft (Phase 1 implemented) |
| `index.html` | Vite entry (redirects to `dist/index.html` on `file://`) | Current |
| `vite.config.ts` | Vite config (relative base) | Current |
| `scripts/inline-build.mjs` | Inlines JS/CSS/fonts into `dist/index.html` | Current |
| `src/App.tsx` | Studio state machine and layout wiring | Current |
| `src/components/` | All UI components (incl. `ProjectBrief.tsx`, `CoopTerminal.tsx`) | Current |
| `src/data/blocks.ts` | Block language registry: kinds, audiences, typed ports, modifiers | Current |
| `src/lib/closure.ts` | Per-app computed core closure | Current |
| `src/lib/projects.ts` | Saved projects registry (new project / switch) | Current |
| `src/lib/orchestrator.ts` | Client for the local orchestrator (health, SSE, coop, contract, session) | Current |
| `src/lib/coop.ts` | AI Co-op command parser/validator | Current |
| `src/lib/` | Research, compile, strategy, designs, runtime, tests, history, assistant | Current |
| `orchestrator/` | Local orchestrator (port 4317): per-project sessions, SSE, OpenCode CLI mode | Current |
| `tessera-mcp/` | MCP server exposing 12 contract tools to OpenCode agents | Current |
| `opencode.jsonc` | Registers `tessera-mcp` for OpenCode | Current |
| `.opencode/` | Block Reference skill + Tessera OpenCode agents | Current |
| `packages/tessera-schema/` | Phase 0 draft contract package (not imported by the app) | Draft |
| `tests/e2e.spec.ts` | Playwright e2e suite (16 specs, orchestrator blocked) | Current |
| `scripts/` | Screenshot + exploratory Playwright scripts (dev-only) | Current |

Maintenance rule: new files get a row above; retired files get their rows updated.
