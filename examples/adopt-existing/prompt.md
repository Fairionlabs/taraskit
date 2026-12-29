Read the existing code in `app/` and reverse-engineer a TarasKit blueprint. **Do NOT modify anything in `app/` yet.**

Use the `taraskit` MCP tools to:
1. `update_app` with an AppSpec that matches the real app.
2. `add_block` / `connect_blocks` / `add_constraint` to describe the real architecture (system blocks, connections, boundaries).
3. `set_model` with the entities, flows, views, roles, jobs and integrations that actually exist in the code.
4. `set_design_directions` with four distinct design directions matching the real UI (each with a prototype blueprint).
5. `set_tests` with 6–10 project-specific tests that describe real behaviour.
6. `validate` and `compile`.

Then write `app/code-map.json` mapping every block id to real files and 1-based line ranges (paths relative to `app/`). Every code file should belong to a block; only README/deploy config are project-level.

Report anything you were unsure about instead of inventing it. Do not scaffold or edit app code — the developer reviews the blueprint first.
