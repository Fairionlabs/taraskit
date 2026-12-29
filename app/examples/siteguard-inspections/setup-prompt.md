The brief is confirmed. Set up this project from the brief in `.taraskit/project.json` using the `taraskit` MCP tools:

1. Replace the draft placeholder app (remove the `draft` tag) with a project-specific `AppSpec` via `update_app`.
2. Author system blocks: `frontend`, `backend`, `database` (SQLite · Cloudflare D1), `shared`, plus modifiers `auth` and `queue`; connect frontend→backend (REST), backend→database (SQL), backend→queue (event), frontend/backend→shared (import); add constraints: backend owns business logic, database access only through backend, every row is tenant-scoped and filtered by tenant_id, inspectors only see assigned inspections, admins manage only their own tenant, reminders run through the queue and never touch the database directly.
3. Author the App Model with `set_model` — entities (tenants, properties, inspections, findings, users), flows (create_inspection, assign_inspector, complete_inspection, resolve_finding), views (admin dashboard, property list, inspection checklist, findings report), roles (admin, manager, inspector), jobs (daily overdue inspection scan) and integration (email reminders).
4. Run the design pass and write four distinct design directions with `set_design_directions`, each with a project-specific prototype blueprint.
5. Write 8–10 project-specific tests with `set_tests` covering tenant isolation, role gates (401/403), inspection flows, finding resolution and the overdue job — no generic boilerplate.
6. Call `validate` and `compile`. Do not scaffold `app/` yet — the builder does that next.
