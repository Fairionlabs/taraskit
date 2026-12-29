# Example — Reading List

**Simple · offline-friendly** · UI + Logic + Store · no backend

A tiny personal reading list: save books, mark finished, add a rating or note. The fastest demo of the core Studio flow.

## What this demo shows
- Brief → blueprint → preview
- Tuning retunes blocks + strategy
- Adding/removing blocks and a custom block
- Editing tests and watching code go **Code not aligned**
- `/code` updates the whole app in place

## Brief
- **Name:** Reading List
- **Idea:** A personal reading list that tracks books I want to read, marks them finished, and shows a short note or rating for each one.
- **Problem:** I forget what I wanted to read next and which books I already finished.
- **Audience:** Individual readers tracking their own books.

## Try it in TarasKit Studio
1. Project switch → **New project**.
2. Paste the brief (or type it) and click **Commit brief**.
3. Inspect the simple graph (UI / Messages / Logic / Store).
4. Drag **Tune** bars, click a block, edit a test — watch the blueprint change.
5. Run `/code` in AI Co-op, then **Preview → Live app → Start app**.

> Offline (no OpenCode) uses the deterministic scripted engine — great for showing the blueprint, tuning, blocks, preview and alignment. With the orchestrator + OpenCode online, the agent also authors the full App Model, design directions and project-specific tests.

## Try it from the CLI
```bash
cd /home/rasha/tessera
# 1. Create a portable workspace (workspace files + git + MCP config)
npm run taraskit -- new "Reading List" --dir ~/taraskit-demos/reading-list --brief examples/reading-list/brief.json
cd ~/taraskit-demos/reading-list

# 2. Optional: real AI builds the blueprint from the brief
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/reading-list/setup-prompt.md)"

# 3. Scaffold the whole app in place, then test it
node /home/rasha/tessera/scripts/taraskit.mjs code
cd app && node --test tests/*.test.mjs
```

- Setup prompt: [`setup-prompt.md`](./setup-prompt.md)
- Brief JSON: [`brief.json`](./brief.json)
- Open the workspace in Studio: **Project switch → Open project… → Open workspace folder** and paste `~/taraskit-demos/reading-list`.

## Developer control checkpoints
- **Tuning:** raise *Security* / *Observability* and watch strategy + config change.
- **Control:** click a block → edit its role/ports; add a custom block with `/add modifier export`.
- **Alignment:** change one test case → header shows **Code not aligned** → open Code to see impacted blocks → `/code` to align.
- **In-place update:** run `/code add a finished-on date` — existing files stay, only the delta changes.

## Keep iterating
```bash
opencode run --agent taraskit-coop --auto "Make one focused change to the blueprint and keep everything else in place."
node /home/rasha/tessera/scripts/taraskit.mjs code
```
Editing the blueprint flips Studio to **Code not aligned**; open Code to see what changed and which blocks are impacted; `/code` updates `app/` in place.
