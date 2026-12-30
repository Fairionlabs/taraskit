# Adopt an existing project

Bring an existing codebase into TarasKit so you can see its code, blocks and blueprint in Studio — then keep developing it with `/code` in place.

> **What TarasKit needs:** a workspace folder with `.taraskit/project.json` (the blueprint), `app/` (your existing code), `app/code-map.json` (block → file lines) and `.taraskit/code.json` (manifest). The original repo stays untouched if you use the snapshot copy below.

## 1. Create a workspace (without mixing git)

```bash
cd /path/to/taraskit
npm run taraskit -- new "My Existing App" --dir ~/taraskit-workspaces/my-app
```

This creates an empty portable workspace with its own `.git`, `.taraskit/`, `opencode.jsonc`, `.mcp.json`, `AGENTS.md` and `.opencode` link.

## 2. Copy your code into `app/` — no `.git` inside

Use a **tracked snapshot** (`git archive`) or `rsync` with exclusions. Never copy `.git` into `app/`.

```bash
cd ~/taraskit-workspaces/my-app
git -C /path/to/existing/repo archive HEAD | tar -x -C app/

# or, if you want uncommitted files too:
# rsync -a --exclude='.git' --exclude='node_modules' --exclude='dist' /path/to/existing/repo/ app/

# sanity check — must print nothing:
find app -name .git

git add app
git commit -m "import existing project into app/"
```

- Existing repo history and remote stay untouched.
- Workspace git history = initial workspace commit + import commit.
- `node_modules`, `dist` and build artifacts are not copied (add them back inside `app/` if you need to run the app).

## 3. Author the blueprint from the code

Run OpenCode in the workspace (WSL terminal if you're on WSL) — or paste the prompt into **AI Co-op** in Studio:

```bash
cd ~/taraskit-workspaces/my-app
opencode run --agent taraskit-coop --auto "$(cat /path/to/taraskit/examples/adopt-existing/prompt.md)"
```

Prompt: [`examples/adopt-existing/prompt.md`](../examples/adopt-existing/prompt.md)

Key points:
- Agent **does not edit `app/`** — it only writes the contract + `app/code-map.json`.
- **Authentic design:** the selected design direction must reproduce the real app UI — exact CSS tokens, typography, layout/chrome and real screen labels; prototype sections mirror the real shell (tabs for decks/tools, cards for areas, stats for layout, steps for flow, text for notes). No fake game board or generic booking form unless the app really is one.
- Review in Studio: blocks, system graph, constraints, App Model, designs, tests. Blueprint preview now prioritises the authored design prototype (so it mirrors the real UI) over the generic ModelPreview.
- Run `/validate` (or MCP `validate`) before moving on.

## 4. Map the code (`app/code-map.json`)

Every block maps to real files and 1-based line ranges:

```json
{
  "blocks": {
    "ui": [{ "file": "src/App.tsx", "start": 1, "end": 120, "symbol": "App" }],
    "processing": [{ "file": "src/api.ts", "start": 1, "end": 80, "symbol": "handlers" }],
    "storage": [{ "file": "src/db.ts", "start": 1, "end": 60, "symbol": "queries" }]
  }
}
```

Only README/deploy config are project-level; everything else should belong to a block so the health strip shows **Orphans: 0** (or near 0).

## 5. Run config for Live app (`app/run.json`)

```json
{
  "mode": "command",
  "command": "npm run dev -- --port $PORT",
  "env": { "NODE_ENV": "development" }
}
```

- `command` — any local dev server (Vite, Next, Express…).
- `wrangler` — existing Cloudflare Worker (`wrangler.jsonc`).
- `node` — app with a `worker.js` Worker entry.
- Install deps inside `app/` first (`cd app && npm install`) if you want Live app to run.

## 6. Align the manifest (without rewriting code)

After the blueprint is reviewed, mark the existing code as aligned to it:

```bash
cd /path/to/taraskit
npm run align -- ~/taraskit-workspaces/my-app
```

This writes `.taraskit/code.json` (`status: ready`, `contractHash`, files, blockMap) and `.taraskit/aligned-contract.json` — no `app/` files are touched. Studio then shows **View code** + **aligned**.

## 7. Continue developing

- Edit the blueprint in Studio / Co-op / MCP → Studio shows **Code not aligned** and the changed areas + impacted blocks.
- Run `/code` (Studio Co-op or `npm run taraskit -- code <id>`) → builder updates `app/` **in place**, never from scratch.
- **Don't run `/code` before reviewing the blueprint** — it will make the builder edit `app/` to match the blueprint.
- Use workspace git to review/revert: `git diff app/`, `git checkout -- app/`.
- Share to Workers from **Preview → Live app → Share** (needs wrangler login).

## Notes & caveats

- Keep `.git` at the **workspace root** only; nested `app/.git` breaks workspace auto-commits.
- `git archive` copies committed files only; use `rsync` if you need uncommitted work.
- `node_modules` is not copied; install inside `app/` for Live app.
- The reverse-engineering pass is AI + your review — correct anything it guessed wrong.
- Legacy `.tessera/` workspaces and `TESSERA_*` env vars still work (auto-migrated/fallback).
