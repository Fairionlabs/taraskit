# Example — Webhook Inbox

**Medium–complex · API + MCP only (no UI)** · api + mcp interfaces + backend + database + shared · cache, queue, ratelimit, search, auth

A developer webhook inbox: receive webhooks on a REST endpoint, verify and store events, browse/replay them via API, and expose the inbox to AI agents through an MCP tool. Rate-limit per token and search by source/status.

## What this demo shows
- A non-UI app shape: interfaces are API + MCP only
- Modifiers change architecture (cache/queue/ratelimit/search/auth)
- External PostgreSQL vs D1 override
- Constraints + tests for API/MCP boundaries
- Same flow works without a human UI

## Brief
- **Name:** Webhook Inbox
- **Idea:** A webhook inbox service for developer teams: receive webhooks on a REST endpoint, verify and store each event, let teammates browse and replay events through an API, and expose the same inbox to AI agents through an MCP tool. Rate-limit per API token and search events by source and status.
- **Problem:** Teams lose webhook deliveries, cannot debug failed payloads, and lack a safe way for agents to inspect events.
- **Audience:** Backend and platform developers, plus AI agents integrating with webhooks.

## Try it in TarasKit Studio
1. Project switch → **New project**, paste the brief, **Commit brief**.
2. In the graph confirm there is **no UI block** — interfaces are API + MCP, plus backend/database/shared.
3. Open the **System graph** to see connections, modifiers and constraints.
4. Run `/code`; open **App code** to inspect the Worker API routes and MCP handler.
5. Start **Live app** and call the API (e.g. `curl http://127.0.0.1:<port>/api/health`).

> Offline (no OpenCode) uses the deterministic scripted engine — great for showing the blueprint, tuning, blocks, preview and alignment. With the orchestrator + OpenCode online, the agent also authors the full App Model, design directions and project-specific tests.

## Try it from the CLI
```bash
cd /home/rasha/tessera
# 1. Create a portable workspace (workspace files + git + MCP config)
npm run taraskit -- new "Webhook Inbox" --dir ~/taraskit-demos/webhook-inbox --brief examples/webhook-inbox/brief.json
cd ~/taraskit-demos/webhook-inbox

# 2. Optional: real AI builds the blueprint from the brief
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/webhook-inbox/setup-prompt.md)"

# 3. Scaffold the whole app in place, then test it
node /home/rasha/tessera/scripts/taraskit.mjs code
cd app && node --test tests/*.test.mjs
```

- Setup prompt: [`setup-prompt.md`](./setup-prompt.md)
- Brief JSON: [`brief.json`](./brief.json)
- Open the workspace in Studio: **Project switch → Open project… → Open workspace folder** and paste `~/taraskit-demos/webhook-inbox`.

## Developer control checkpoints
- **Shape the product:** add a UI block from the palette → the blueprint changes; remove it again to keep API/MCP-only.
- **Modifiers:** toggle `search` / `cache` / `ratelimit` → config keys and tests update; run `/code` to align.
- **Storage:** override `database` to PostgreSQL / external → `DATABASE_URL` appears and D1 config disappears.
- **Boundaries:** add a constraint “agents can only read events, never delete them” and inspect how `/code` reflects it.

## Keep iterating
```bash
opencode run --agent taraskit-coop --auto "Make one focused change to the blueprint and keep everything else in place."
node /home/rasha/tessera/scripts/taraskit.mjs code
```
Editing the blueprint flips Studio to **Code not aligned**; open Code to see what changed and which blocks are impacted; `/code` updates `app/` in place.
