# Example — SiteGuard Inspections

**Complex · multi-tenant + jobs + integrations** · frontend + backend + database + shared + auth + queue · multi-tenant roles + scheduled reminders

A multi-tenant property inspection platform: managers create properties and inspections, inspectors complete checklist findings, admins track overdue checks with scheduled reminders and role-scoped dashboards.

## What this demo shows
- Full complex system with tenant boundaries
- App Model across multiple entities/flows/roles/jobs
- D1 + queues + cron + email integration
- Constraints that matter in generated code
- Health strip, misalignment and Workers share

## Brief
- **Name:** SiteGuard Inspections
- **Idea:** A multi-tenant property inspection platform where property managers create properties and inspections, field inspectors complete checklist findings, and admins track overdue inspections with scheduled reminders and role-scoped dashboards.
- **Problem:** Property teams track inspections in spreadsheets, lose findings and miss recurring safety checks across buildings and tenants.
- **Audience:** Property management companies, field inspectors and operations admins.

## Try it in TarasKit Studio
1. Project switch → **New project**, paste the brief, **Commit brief**.
2. Open the **System graph** → inspect layers, drill into the backend, read constraints.
3. Open **Tests** (tenant/role/flow/job cases) and **Designs** (4 directions).
4. Run `/code` — the builder scaffolds `frontend/`, `backend/`, `database/schema.sql`, `shared/`, `wrangler.jsonc`, `app/tests/*.test.mjs`.
5. Start **Live app**, run **App tests**, check the **health strip**.

> Offline (no OpenCode) uses the deterministic scripted engine — great for showing the blueprint, tuning, blocks, preview and alignment. With the orchestrator + OpenCode online, the agent also authors the full App Model, design directions and project-specific tests.

## Try it from the CLI
```bash
cd /home/rasha/tessera
# 1. Create a portable workspace (workspace files + git + MCP config)
npm run taraskit -- new "SiteGuard Inspections" --dir ~/taraskit-demos/siteguard-inspections --brief examples/siteguard-inspections/brief.json
cd ~/taraskit-demos/siteguard-inspections

# 2. Optional: real AI builds the blueprint from the brief
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/siteguard-inspections/setup-prompt.md)"

# 3. Scaffold the whole app in place, then test it
node /home/rasha/tessera/scripts/taraskit.mjs code
cd app && node --test tests/*.test.mjs
```

- Setup prompt: [`setup-prompt.md`](./setup-prompt.md)
- Brief JSON: [`brief.json`](./brief.json)
- Open the workspace in Studio: **Project switch → Open project… → Open workspace folder** and paste `~/taraskit-demos/siteguard-inspections`.

## Developer control checkpoints
- **Control the architecture:** override the store to PostgreSQL / external provider → target + config flip; override back to D1.
- **Control the rules:** add a constraint like “inspectors cannot edit completed inspections”; inspect how `/code` honours it.
- **Control the scope:** remove the `queue` modifier or add `cache` from the palette → strategy/config/tests update; run `/code` to align.
- **Control changes:** edit a flow or role in Co-op/MCP → **Code not aligned** shows impacted blocks → `/code` updates in place.
- **Ship:** **Preview → Live app → Share** (wrangler login needed).

## Keep iterating
```bash
opencode run --agent taraskit-coop --auto "Make one focused change to the blueprint and keep everything else in place."
node /home/rasha/tessera/scripts/taraskit.mjs code
```
Editing the blueprint flips Studio to **Code not aligned**; open Code to see what changed and which blocks are impacted; `/code` updates `app/` in place.
