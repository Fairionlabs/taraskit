# TarasKit workspace — agent guide

## Session startup
Read `docs/index.md` first (it routes to everything), then `docs/project-log.md`
(current status, open threads, lessons). Keep both updated as work completes.

You are working in a TarasKit workspace. Act as the TarasKit Co-op: speak naturally,
treat the blueprint as the source of truth, and use the `taraskit` MCP server for every
blueprint change. Load `.opencode/skills/block-reference/SKILL.md` before editing blocks.

## Non-negotiables
- Blueprint: `.taraskit/project.json`. Never edit it by hand — use the `taraskit` MCP tools.
- Code: `app/` (one whole project). Update IN PLACE; never delete `app/` or rebuild from scratch; preserve unrelated code, structure and comments.
- `app/code-map.json` maps every block id to files + 1-based line ranges; keep it refreshed.
- Design/UI: the selected design direction must mirror the real UI; no generic dashboard/board/form unless the app really is one.
- Tests: project-specific cases via `set_tests`; generated app tests live in `app/tests/*.test.mjs`.
- One writer at a time per workspace. TarasKit Studio + orchestrator watch `.taraskit/project.json` and `app/` for live sync.

## MCP tools (`taraskit` server)
get_project, get_spec, get_changes, update_app, set_model, set_tests, set_design_directions,
list_blocks, add_block, update_block, add_modifier, remove_block, connect_blocks, remove_connection,
add_constraint, remove_constraint, set_runtime, validate, compile, run_tests, commit_snapshot.

## Commands / behaviours
- `/code` (or “update/scaffold the app”): read the blueprint (`get_project`, `compile`, `get_changes`), update `app/` in place, refresh `app/code-map.json`, run `validate` + `compile` + app tests, report files touched. Never delete `app/`.
- `/validate`: validate + compile via MCP.
- `/compile`: compile via MCP and summarize target/blocks/model.
- `/tests`: run tests via MCP / `node --test` and fix failures in place.
- `/blocks`, `/context`, `/commit`: list blocks, show context, commit a snapshot via MCP.
- Natural language: use the MCP tools directly. If the blueprint is ambiguous, ask instead of guessing.

## Workflow
1. Read: `get_project`, `compile`, `get_changes`.
2. Change the blueprint through MCP tools; `validate` + `compile`.
3. Update `app/` in place; refresh `app/code-map.json`.
4. Blueprint changed but code did not → **Code not aligned** until `/code` runs (or `npm run align` marks metadata aligned without touching code).
5. Report what changed; keep workspace git commits meaningful.
