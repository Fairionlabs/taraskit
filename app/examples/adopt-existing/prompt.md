Read the existing code in `app/` and reverse-engineer a TarasKit blueprint. **Do NOT modify anything in `app/` yet.**

## Read the real app first
Before writing the blueprint, inspect the actual UI source: entry HTML, main app shell, components, styles/tokens, design docs or reference screens. Extract:
- exact colour tokens (background, card/surface, ink, accent, soft, muted, danger) and light/dark mode
- typography (display/body/mono, weights, density, radius)
- real layout/chrome (top bar, rails, canvas, panels, deck, modals, bottom bar…)
- real screens/areas and interactions (labels from the code, not invented ones)

## Blueprint rules
Use the `taraskit` MCP tools to:
1. `update_app` with an **honest AppSpec** matching the real app: real title/copy, items = real screens/areas, fields only if the app really has a form/brief; never turn a tool/dashboard into a generic booking form.
2. `add_block` / `connect_blocks` / `add_constraint` to describe the real architecture (system blocks, connections, boundaries).
3. `set_model` with the entities, flows, views, roles, jobs and integrations that actually exist in the code.
4. `set_design_directions` with **4 distinct directions where the selected direction (`designId`) is an authentic reproduction of the real UI**:
   - selected direction tokens must match the real CSS tokens;
   - its `prototype` must mirror the real shell/screens with real labels (use `tabs` for deck/tool panels, `cards` for real areas, `stats` for shell layout, `steps` for real flow, `text` for shell notes);
   - never use `board` unless the app is a game; never use `form` unless the app is form-first;
   - other 3 directions are clearly labelled alternatives, not copies.
5. `set_tests` with 6–10 project-specific tests that describe real behaviour.
6. `validate` and `compile`.

Then write `app/code-map.json` mapping every block id to real files and 1-based line ranges (paths relative to `app/`). Every code file should belong to a block; only README/deploy config are project-level.

Report anything the prototype schema cannot represent instead of faking it. Do not scaffold or edit app code — the developer reviews the blueprint first.
