The brief is confirmed. Set up this project from the brief in `.taraskit/project.json` using the `taraskit` MCP tools:

1. Replace the draft placeholder app (remove the `draft` tag) with a project-specific `AppSpec` via `update_app`.
2. Author system blocks: `frontend`, `backend`, `database` (SQLite · Cloudflare D1) and `shared`; connect frontend→backend (REST), backend→database (SQL), both→shared (import); add constraints (backend owns business logic, database access only through backend, visitors only see their own repair status, fixers see assigned jobs).
3. Author the App Model with `set_model` — entities (visitors, repairs, fixers, drop-off slots), flows (request_repair, triage_repair, complete_repair, mark_picked_up), views (intake form, repair board, fixer queue, coordinator schedule), roles (coordinator, fixer, visitor) and jobs (pickup reminder) + email integration.
4. Run the design pass and write four distinct design directions with `set_design_directions`, each with a project-specific prototype blueprint.
5. Write 6–10 project-specific tests with `set_tests` covering entities, validation, flows, role gates and the pickup reminder job — no generic boilerplate.
6. Call `validate` and `compile`. Do not scaffold `app/` yet — the builder does that next.
