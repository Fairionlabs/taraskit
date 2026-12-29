# TarasKit project workspace

This workspace is shared by TarasKit Studio and any MCP-capable coding agent.

- Blueprint (source of truth): `.taraskit/project.json`
- Generated app code: `app/` (scaffolded as one project, never per block)
- Block → code locations: `app/code-map.json` (metadata only)
- Code manifest: `.taraskit/code.json`

## MCP

Connect the `taraskit` MCP server (see `opencode.jsonc` or `.mcp.json`) with
`TARASKIT_PROJECT_FILE` pointing at `.taraskit/project.json`.

Tools: get_project, get_spec, get_changes, update_app, set_model, set_tests, set_design_directions,
list_blocks, add_block, update_block, add_modifier, remove_block, connect_blocks, remove_connection,
add_constraint, remove_constraint, set_runtime, validate, compile, run_tests, commit_snapshot.

## Process

1. Read the blueprint (`get_project`, `compile`).
2. Edit blocks / app / design through the MCP tools, then `validate` + `compile`.
3. Keep code and blueprint aligned in the same run: whenever you change blocks, app or
   design, update the existing files in `app/` IN PLACE (never delete app/ or start from
   scratch) and refresh `app/code-map.json` line ranges. Preserve unrelated code.
   TarasKit Studio watches the workspace and shows View code / Code not aligned.
4. Tests start empty; add project-specific tests with set_tests (no generic boilerplate).
5. This workspace is a git repo — the orchestrator commits after AI/codegen changes.
