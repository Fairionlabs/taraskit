The brief is confirmed. Set up this project from the brief in `.taraskit/project.json` using the `taraskit` MCP tools:

1. Replace the draft placeholder app (remove the `draft` tag) with a project-specific `AppSpec` via `update_app`.
2. This is an API + MCP product — no human UI. Enable interfaces `api` and `mcp` and do not add a UI block. Add modifiers `cache`, `queue`, `ratelimit`, `search` and `auth`.
3. Author system blocks: `backend`, `database` (SQLite · Cloudflare D1), `shared` (no frontend); connect mcp→backend (REST/MCP), backend→database (SQL), backend→shared (import); add constraints: backend owns validation and storage, no direct database access from MCP, webhook payloads are immutable once stored, replay enqueues a new delivery and never mutates the original event, API tokens are rate-limited per token.
4. Author the App Model with `set_model` — entities (sources, events, deliveries, api_tokens), flows (receive_webhook, verify_signature, replay_event, search_events), views (API/MCP list + event detail), roles (api_client, agent), jobs (retry_failed_delivery) and integration (webhook source verification).
5. Write 6–10 project-specific tests with `set_tests` covering webhook receive, payload immutability, rate limit, replay queue, search filters and MCP access boundaries — no generic boilerplate.
6. Run the design pass with `set_design_directions` (API/MCP docs + console-style prototypes) and call `validate` + `compile`. Do not scaffold `app/` yet — the builder does that next.
