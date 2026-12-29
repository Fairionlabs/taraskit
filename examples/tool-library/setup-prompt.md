The brief is confirmed. Set up this project from scratch from the brief in `.taraskit/project.json` using the `taraskit` MCP tools:

1. Replace the draft placeholder app (remove the `draft` tag) with a project-specific `AppSpec` via `update_app`.
2. Derive the block graph (closure + any justified system blocks, connections and constraints) and validate it.
3. Author the App Model with `set_model` — entities (tools, members, loans/reservations, …), flows (reserve, checkout, return, overdue reminder, …), views (catalog, tool detail, loan form, dashboard), roles (librarian, member), jobs (overdue reminder) and integrations (email).
4. Run the design pass and write four distinct design directions with `set_design_directions`, each with a project-specific prototype blueprint.
5. Write 4–10 project-specific tests with `set_tests` covering this brief and model (entities/fields, key flows, role rules, validation, jobs) — no generic boilerplate.
6. Call `validate` and `compile`. Do not scaffold `app/` yet — the builder does that next.
