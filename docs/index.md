# Index — TarasKit workspace (my-app)

Routing table: if a task mentions… → go to.

| Task mentions… | Go to |
|---|---|
| Current status, open threads, lessons | `project-log.md` |
| Blueprint contract (source of truth) | `../.taraskit/project.json` (edit via `taraskit` MCP tools only) |
| App code + block→file map | `../app/` and `../app/code-map.json` |
| App architecture, commands, conventions, block language | `../app/AGENTS.md` |
| Detailed project history, routing, decisions | `../app/docs/index.md`, `../app/docs/project-log.md` |
| AI Co-op build/plan mode | `../app/src/App.tsx`, `../app/src/lib/coop.ts`, `../app/orchestrator/src/index.ts`, `../app/.opencode/agents/taraskit-coop-plan.md` |
| Preview parity + code-drift detection | `../app/src/components/PreviewApp.tsx`, `../app/src/components/Stage.tsx`, `../app/src/components/Designs.tsx`, `../app/src/components/Header.tsx`, `../app/src/components/CodeView.tsx`, `../app/orchestrator/src/index.ts` (`/drift`), `../app/tests/code-drift.test.mjs` |
| Tests | `../app/tests/*.test.mjs` (`npm test` in `app/`), `../app/tests/e2e.spec.ts` (`npm run test:e2e`) |
| Alignment state (code vs contract) | `../.taraskit/code.json`, `../.taraskit/aligned-contract.json` |
| Article / blog drafts | `blog/what-comes-after-prompting.md` |
| Repo overview + quick start | `../README.md`, `../LICENSE`, `../NOTICE` |
| Workspace MCP/agent config | `../opencode.jsonc`, `../.mcp.json`, `../.opencode/`, `../AGENTS.md` |

## File map

| Path | What | State |
|---|---|---|
| `.taraskit/` | Blueprint contract, code manifest, session, history | Active |
| `app/` | Generated/aligned TarasKit app project (Studio + orchestrator + MCP) | Active |
| `docs/` | Workspace routing, project log, blog drafts | Active |
| `AGENTS.md` | Workspace agent guide | Active |
| `README.md` | Repo overview (workspace layout + quick start) | Active |
| `LICENSE`, `NOTICE` | Apache-2.0 + Fairion Labs | Active |
| `opencode.jsonc`, `.mcp.json`, `.opencode/` | Workspace MCP + agent config (relative paths, real agent pack) | Active |

## Maintenance rule
Update this file-map row and `project-log.md` whenever a file is added, moved or retired.
