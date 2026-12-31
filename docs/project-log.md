# Project Log — TarasKit workspace (my-app)

Updated: Thu Dec 31 2026
Session: Workspace merged with upstream product updates, made portable, and published as the TarasKit repo (old main kept on `pre-workspace`)
Next action: verify `:46417` UI; try the app on another machine/clone; keep developing in the workspace with `git push` from the workspace repo.

## TL;DR
This workspace holds the TarasKit blueprint (`.taraskit/project.json`) and its aligned app
(`app/` — Studio UI + local orchestrator + MCP server). AI Co-op now has OpenCode-style
build/plan mode: the mode pill / Tab / `/plan` `/build` switch a session between build
(mutations apply) and plan (read-only; local mutating commands, codegen and contract
writes are blocked; OpenCode runs `taraskit-coop-plan`).

## Status board

| Area | Status |
|---|---|
| Blueprint contract | ✅ valid (`validate` true, 14 blocks compiled) |
| App code aligned | ✅ updated in place; `app/code-map.json` ranges refreshed |
| AI Co-op build/plan mode | ✅ done — Studio state/pill/Tab/guards + orchestrator `mode`/`/mode`/plan agent + tests |
| Preview parity (authored prototype priority + Blueprint real-app preview + Designs live frame) | ✅ synced from official repo (`PreviewApp.tsx`, `Stage.tsx`, `Designs.tsx` + CSS) |
| Code-drift detection (code-only edits, separate from misalignment) | ✅ ported — manifest `appHash`/`baselineFiles`, watcher `codeOnlyEdits`, `/drift` accept, header/health/CodeView UI |
| AI Co-op `/config` + `/tune` + terminal polish | ✅ done — list/add/set/remove env keys, tune bars, flat dock, inline mode prompt, statusline, Ctrl+L/Ctrl+C |
| Inspector unified (inline + full screen) | ✅ one `canvasProps` for both views; View code enabled in full screen; floating panel scrolls inside viewport on narrow screens; "Code lives in" scrolls with content so action buttons always stay visible |
| Code view block map | ✅ locations grouped per file, capped at 6 chips + "+N more files" toggle, bounded chip bar (max-height 72px) so code always stays visible |
| On-demand pseudocode | ✅ per-file AI icon in code pane (AI online, offline heuristic), cached in `.taraskit/pseudocode.json`, stale-marked on code change, manual Regenerate only |
| Blueprint + manifest aligned | ✅ `update_app` / `set_model` / `set_tests` via MCP; `align-manifest` 0 orphans |
| Published repo layout | ✅ workspace repo is the published repo: root = blueprint + workspace docs, `app/` = product source; portable relative MCP paths + real `.opencode/` dir; root README/LICENSE/NOTICE |
| Upstream merge | ✅ official README/opencode/designer/examples/docs + orchestrator template/CORS/e2e drift test merged into `app/`; workspace features kept |
| Node tests (`npm test` in `app/`) | ✅ 55/55 pass (incl. `t-code-drift`, `t-coop-config-tune`, `t-pseudocode`) |
| E2E (`npm run test:e2e`) | ✅ 41/41 (40 passed + 1 timing flake that passed on rerun) |
| Build (`npm run build` in `app/`) | ✅ clean |

## Open threads
- Re-run the full Playwright suite on a fresh dev-server port (5173 may host another
  workspace's stale vite; `reuseExistingServer` reuses it).
- The blueprint had `queue` enabled manually before this session; contract tests and
  `code-map.json` were refreshed to match (queue → orchestrator write lock + `QUEUE_ID` config).

## Experiments

| Date | Experiment | Outcome |
|---|---|---|
| 2026-12-31 | Published workspace repo as `Fairionlabs/taraskit` main; old `main` (`520ba1c`) saved on `pre-workspace` branch | Merge + portability + tests done; `npm run align` 190 files / 0 orphans; build clean |
| 2026-12-30 | Preview parity after syncing `PreviewApp.tsx` / `Stage.tsx` / `Designs.tsx` + CSS into `app/` | `tsc --noEmit` clean; workspace `npm test` 47/47 then 48/48 |
| 2026-12-30 | Code drift on `my-app`: edit `app/README.md` → health `drift.files: ['README.md']`, aligned stays `aligned`; `POST /drift` clears drift; watcher stores `codeOnlyEdits` and keeps baseline; revert clears drift; `t-code-drift` in `tests/code-drift.test.mjs` | Passed (48/48) |
| 2026-12-30 | Orchestrator session `mode` persisted in `.taraskit/coop-session.json`, `POST /mode`, `mode` on `/coop`, plan blocks `/code` (409) and mutating slash verbs | Verified by `t-coop-mode` in `tests/orchestrator.test.mjs` |
| 2026-12-30 | Studio plan mode blocks `/add` etc., `/code`, codegen intent and local natural-language actions; mode stored in `taraskit:coop-mode:v1:<projectId>` | Verified by studio-ui contract test + e2e test |
| 2026-12-31 | `/config` + `/tune` commands in the Co-op terminal; plan blocks config mutations and `/tune`, `/config` list allowed; terminal polish | Verified by `t-coop-config-tune` (studio-ui + e2e), `npm test` 49/49 |

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-31 | The published repo is a TarasKit workspace (blueprint at root, product source in `app/`) | One copy of the code, no sync mirror; dogfooding visible in the repo |
| 2026-12-30 | Code-drift is separate from misalignment: blueprint→code mismatch = `Code not aligned`; code-only edit = amber `Code drift · N` + changed files + Accept baseline (`POST /api/projects/:id/drift`); `/code` prompts warn to preserve/reconcile | Blueprint stays source of truth; code-only edits must be visible, not silently absorbed |
| 2026-12-30 | Added blueprint test case `t-code-drift` via MCP `set_tests` (12 cases total); contract test updated to 12 | Test changes live in the blueprint |
| 2026-12-30 | Plan mode is enforced on both sides: Studio blocks before routing; orchestrator uses `taraskit-coop-plan` and reverts contract changes if they slip through | Local scripted path and real OpenCode path must both be read-only |
| 2026-12-30 | Brief setup always runs in build mode | Brief commit writes the blueprint, so plan mode must not block it |
| 2026-12-30 | Strip `NODE_TEST_CONTEXT` when orchestrator spawns app tests | Nested `node --test` silently emitted no output under the parent runner |

## Learnings

| Date | Learning |
|---|---|
| 2026-12-30 | Blueprint was intact — generic preview came from stale `app/` UI code (`isRichModel` early return before `design.prototype`) | Sync upstream preview fixes into the workspace app copy after UI fixes |
| 2026-12-30 | `node --test` nested inside `node --test` needs a clean env or results disappear. |
| 2026-12-30 | Playwright on port 5173 can reuse another workspace's dev server — verify the port owner. |

## Inventory
- Workspace root: `.taraskit/` (blueprint + code manifest + session + history), `app/`, `docs/`, `AGENTS.md`.
- Detailed docs live in `app/docs/index.md` and `app/docs/project-log.md`.

## Ops notes
- Commands run in `app/`: `npm test`, `npm run build`, `npm run test:e2e`.
- Blueprint changes go through the `taraskit` MCP tools, never by editing `.taraskit/project.json`.
