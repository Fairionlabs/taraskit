# Examples

Pick a project by complexity. Each folder has a `brief.json`, an OpenCode `setup-prompt.md`, and a `README.md` with Studio + CLI steps and **developer-control checkpoints**.

| Example | Level | Shape | Best for showing |
|---|---|---|---|
| [Reading List](reading-list/README.md) | **Simple** | UI + Logic + Store | Core Studio flow, tuning, blocks, alignment — works fully offline |
| [Repair Café](repair-cafe/README.md) | **Medium** | frontend/backend/database/shared · roles + flows + reminder job | System graph, App Model, D1, role gates, app tests |
| [SiteGuard Inspections](siteguard-inspections/README.md) | **Complex** | multi-tenant · auth + queue · jobs + integrations | Tenant constraints, runtime overrides, scheduled jobs, Workers share |
| [Webhook Inbox](webhook-inbox/README.md) | **Medium–complex** | API + MCP only (no UI) | Non-UI app shape, modifiers, API/MCP boundaries, PostgreSQL override |
| [Tool Library](tool-library/README.md) | **Complex** | frontend/backend/database/shared + modifiers | End-to-end CLI + OpenCode flow with `app/tests/*.test.mjs` |

## Quick demo script (5 minutes, offline)
1. `npm run dev` → open http://localhost:5173.
2. Project switch → **New project** → paste the **Reading List** brief → **Commit brief**.
3. Tune a bar, inspect a block, edit a test → see **Code not aligned**.
4. AI Co-op `/code` → **Preview → Live app → Start app**.
5. Repeat with **Repair Café** or **SiteGuard Inspections** to show the system graph and constraints.

## With real AI (OpenCode)
Start `orchestrator/` (`npm run dev`) and keep `opencode` on `PATH`; then follow any example README's CLI section or paste its `setup-prompt.md` into AI Co-op.

All examples create **portable workspaces** — commit them, open them from Studio, or drive them from any MCP agent.
