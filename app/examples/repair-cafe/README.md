# Example — Repair Café

**Medium · App Model + D1 + roles** · frontend + backend + database + shared · roles, flows, reminder job

A volunteer repair café: visitors request repairs for small appliances and bikes, fixers triage and update jobs, coordinators schedule drop-off slots and send pickup reminders.

## What this demo shows
- System graph with folders per deployable
- App Model: entities, flows, roles, views, jobs
- D1 target + generated app tests
- Role gates + constraints
- Live app + health strip

## Brief
- **Name:** Repair Café
- **Idea:** A neighborhood repair café where visitors request repairs for small appliances and bikes, volunteer fixers triage and update jobs, and coordinators schedule drop-off slots and send pickup reminders.
- **Problem:** Volunteer repair cafés track requests on paper and lose track of which fixer owns a repair or when it is ready for pickup.
- **Audience:** Volunteer-run repair cafés, fixers, coordinators and visitors.

## Try it in TarasKit Studio
1. Project switch → **New project**, paste the brief, **Commit brief**.
2. With OpenCode online the agent proposes the system graph, model, designs and tests; offline the scripted engine gives you the starting blocks to shape.
3. Open the **System graph** to inspect deployables, connections and constraints.
4. Check **Tests** (project-specific cases) and **Designs** (4 directions + prototypes).
5. Run `/code`, then **Preview → Live app → Start app** and **Tests → App tests → Run**.

> Offline (no OpenCode) uses the deterministic scripted engine — great for showing the blueprint, tuning, blocks, preview and alignment. With the orchestrator + OpenCode online, the agent also authors the full App Model, design directions and project-specific tests.

## Try it from the CLI
```bash
cd /home/rasha/tessera
# 1. Create a portable workspace (workspace files + git + MCP config)
npm run taraskit -- new "Repair Café" --dir ~/taraskit-demos/repair-cafe --brief examples/repair-cafe/brief.json
cd ~/taraskit-demos/repair-cafe

# 2. Optional: real AI builds the blueprint from the brief
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/repair-cafe/setup-prompt.md)"

# 3. Scaffold the whole app in place, then test it
node /home/rasha/tessera/scripts/taraskit.mjs code
cd app && node --test tests/*.test.mjs
```

- Setup prompt: [`setup-prompt.md`](./setup-prompt.md)
- Brief JSON: [`brief.json`](./brief.json)
- Open the workspace in Studio: **Project switch → Open project… → Open workspace folder** and paste `~/taraskit-demos/repair-cafe`.

## Developer control checkpoints
- **Architecture:** click `database` → override runtime/hosting to PostgreSQL; config flips to `DATABASE_URL` and strategy updates. Switch back to D1.
- **Constraints:** add one with `/constraint` or Co-op — see it in the system graph and in `/code` behaviour.
- **Model:** open a block with model detail (entities/flows/roles/jobs) and check **App code** mapping.
- **Tests:** edit a role expectation in Tests → **Code not aligned** → `/code` updates `app/tests/*.test.mjs`.

## Keep iterating
```bash
opencode run --agent taraskit-coop --auto "Make one focused change to the blueprint and keep everything else in place."
node /home/rasha/tessera/scripts/taraskit.mjs code
```
Editing the blueprint flips Studio to **Code not aligned**; open Code to see what changed and which blocks are impacted; `/code` updates `app/` in place.
