<p align="center">
  <img src="designs/taraskit-logo.png" width="140" alt="TarasKit logo" />
</p>

# TarasKit

### Build complex apps with AI. Stay in control.

**TarasKit** is an open-source, developer-first programming flow for building complex apps with AI — without giving up control.

- **TarasKit (open source)** — the workspace + blueprint format, schema, CLI, MCP server, orchestrator and agents.
- **TarasKit Studio** — the included visual client. One way to work with the open format; the CLI and any MCP agent are peers.

> **Not another prompt-to-app generator.** The brief seeds a blueprint. You own the architecture. AI moves fast inside it. The compiler disposes.

**New here?**
- Read the **[Studio guide](docs/studio-guide.md)** — quick start, components, what happens behind the scenes.
- In Studio, press **`G`** or click the book icon for the in-app guide.
- Open format spec: **[spec/README.md](spec/README.md)**.

---

## ⚡ Run it (offline, zero setup)

```bash
git clone https://github.com/Fairionlabs/taraskit.git
cd taraskit/app
npm install
npm run dev
```

Open **http://localhost:5173**.

- Works offline with a deterministic scripted engine — no API keys needed.
- Prefer one file? `npm run build` → double-click **`dist/index.html`** (works from `file://`).
- Or `npm run preview` → http://localhost:4173.

---

## 🧭 How it works

1. **Seed** — start from a brief. It seeds the blueprint; it does not replace your judgement.
2. **Shape** — edit the graph, system boundaries, constraints, App Model, tuning, design, tests and config in Studio or through Co-op / MCP.
3. **Compile** — a deterministic compiler turns the blueprint into the graph, strategy, config, preview and test intent.
4. **Align** — `/code` updates the real app in `app/` in place. Blueprint changes show **Code not aligned** + what changed and which blocks are impacted.
5. **Run, test, ship** — live generated app, real app tests, health strip, per-project git, Workers share.

**Why developers like it**
- 🎛️ **You stay the architect** — explicit blueprint, not a black box.
- 🎓 **Great for learning system design** — see blocks, connections, roles and data model; change one thing and watch the effect.
- ⚡ **AI speed** — `/code` updates the whole app in place; never per block, never from scratch.
- 🧱 **Complex apps are first-class** — system blocks, D1/Postgres, roles, flows, jobs, tenant boundaries, tests, deploy.
- 🔌 **Use the AI you want** — built-in AI Co-op or any MCP-capable coding agent side by side.

---

## 🤖 Real AI (optional)

**Two modes — pick one:**

| Mode | Needs OpenCode? | What you get |
|---|---|---|
| **Offline / scripted** (default) | ❌ No | Clone → `npm install && npm run dev` works fully. Deterministic engine: blueprint, preview, designs, scripted `/code`, tests. No keys, no network. |
| **Real AI** | ✅ Yes — local `opencode` CLI on `PATH` | Orchestrator runs `opencode run --agent taraskit-coop --format json` in the workspace. OpenCode uses its own configured model/auth. |

> TarasKit does **not** call a hosted OpenCode service — real AI uses your local `opencode` CLI.

### Enable real AI

**Prerequisites**
1. Install the **OpenCode CLI** and make sure it’s on `PATH` (`opencode --version` works).
2. Sign in / configure a model in OpenCode (`opencode auth login` or your provider env keys — OpenCode handles its own auth).
3. Node 22+.

```bash
# terminal 1 — build the MCP server once (or after changes)
cd taraskit-mcp && npm install && npm run build

# terminal 2 — start the local AI backbone
cd orchestrator && npm install && npm run dev

# terminal 3 — Studio
npm run dev
```

- `opencode` on `PATH` → orchestrator runs in **opencode** mode.
- Force scripted mode even if OpenCode is installed: `TARASKIT_OPENCODE=off npm run dev` inside `orchestrator/`.
- **No manual MCP config needed** — the orchestrator generates per-workspace `opencode.jsonc` + `.mcp.json`, symlinks `.opencode` (agents + Block Reference), and points OpenCode at `taraskit-mcp`.
- **OpenCode opens as `taraskit-coop`** in a workspace (`default_agent`) and preconfigures TarasKit slash commands: `/code`, `/validate`, `/compile`, `/tests`, `/blocks`, `/context`, `/commit`. Any other MCP client reads the workspace `AGENTS.md` for the same Co-op behaviour.
- Each workspace is a portable folder: `.taraskit/project.json` (blueprint), `app/` (generated app), `app/code-map.json`, MCP configs, agents link and `.git`.
- **No OpenCode?** Use any MCP-capable agent (Claude Code, Cursor, Codex, …) via **Project switch → Copy MCP snippet**, or stay on the offline scripted engine.

---

## 🖥️ CLI

```bash
npm run taraskit -- new "My App"             # creates ./my-app/ in current folder
npm run taraskit -- new "My App" --dir ~/apps/my-app
npm run taraskit -- new "My App" --library   # ~/.taraskit/projects/<id>
npm run taraskit -- list
npm run taraskit -- code [projectId]
```

- Workspaces are **portable folders** — commit them, inspect them, or drive them from any MCP client.
- Open any existing workspace folder: **Project switch → Open project… → Open workspace folder**.

---

## 🧲 Adopt an existing project

Bring an existing repo into a workspace, see its code/blocks in Studio, and keep developing with `/code` in place — without touching the original repo or mixing git histories.

```bash
# 1. empty workspace
npm run taraskit -- new "My Existing App" --dir ~/taraskit-workspaces/my-app
cd ~/taraskit-workspaces/my-app

# 2. snapshot copy of your tracked files — no .git inside app/
git -C /path/to/existing/repo archive HEAD | tar -x -C app/
find app -name .git          # must be empty
git add app && git commit -m "import existing project into app/"

# 3. reverse-engineer blueprint + code map (does NOT edit app/)
opencode run --agent taraskit-coop --auto "$(cat /path/to/taraskit/examples/adopt-existing/prompt.md)"

# 4. review blueprint in Studio, then align manifest (no code changes)
cd /path/to/taraskit
npm run align -- ~/taraskit-workspaces/my-app
```

- Keep `.git` only at the workspace root; never copy `.git` into `app/`.
- Don’t run `/code` until you review the blueprint — it updates `app/` in place.
- Add `app/run.json` (`mode: "command"`) to run the existing stack in **Live app**.
- Full guide: **[docs/adopt-existing.md](docs/adopt-existing.md)** · prompt: **[examples/adopt-existing/prompt.md](examples/adopt-existing/prompt.md)**.

---

## 🧩 What's inside Studio

| Area | One-liner |
|---|---|
| **Project Brief** | Seed the blueprint: idea, problem, audience, optional app name, design references. |
| **Program graph** | Your architecture: interfaces, logic, store, modifiers, system blocks, connections, constraints. |
| **Inspector** | Block details, typed ports, runtime overrides, model, **View code** / **View in blueprint**. |
| **Tune pill** | 8 sliders that retune blocks, strategy, config and tests. |
| **AI Co-op** | Developer authoring surface: chat, slash commands, `/code`, model picker, metrics. |
| **Preview** | **Blueprint preview** + **Live app** (real generated Worker + D1 + frontend), health strip, Share. |
| **Designs** | 4 distinct UI directions with clickable project-specific prototypes. |
| **Tests** | Test intent + **App tests** running the generated `app/tests/*.test.mjs` with `node --test`. |
| **Code view** | Blueprint (`taraskit.tsr`) and App code, file browser, misalignment details + impacted blocks. |
| **Docs / History / Plan / Config** | AI docs, snapshot history + workspace git, production runbook, env keys. |

**Shortcuts:** `⌘K` palette · `?` shortcuts · `G` guide · `P` Preview · `D` Designs · `T` Tests · `C` Code · `H` History · `B` Brief · `A` blocks flyout · `Esc` close top layer.

---

## 🧱 Repo map

```
src/                    TarasKit Studio (React UI)
orchestrator/           local AI backbone + runner + health + deploy (port 4317)
taraskit-mcp/           MCP server: validated blueprint tools for agents
packages/taraskit-schema/  contract schema + JSON Schema + reference examples
scripts/taraskit.mjs    CLI
.opencode/              Block Reference skill + TarasKit agents
spec/                   open format spec (workspace + blueprint)
docs/                   guide, index, project log, integration plan
examples/tool-library/  end-to-end example workspace
designs/                logo + Studio 3001 design study
```

---

## 🧪 Tests & build

```bash
npm run build      # tsc --noEmit + bundle + inline dist/index.html
npm run test:e2e   # Playwright (reuses dev server :5173, system Chrome, blocks orchestrator)
```

---

## 🔗 Docs

- **[Studio guide](docs/studio-guide.md)** — quick start, components, background flows, reference
- **[Open format spec](spec/README.md)** — workspace layout + contract format
- **[Adopt an existing project](docs/adopt-existing.md)** — wrap an existing repo, reverse-engineer its blueprint, align without rewriting code
- **[Orchestrator API](orchestrator/README.md)** — endpoints, modes, env vars
- **[Examples](examples/README.md)** — 5 projects from simple to complex, with demo scripts + control checkpoints
- **[Tool Library example](examples/tool-library/README.md)** — command-line OpenCode flow
- **[Docs index](docs/index.md)** — routing table to everything

---

## 📄 License

**Apache-2.0** — free to use, modify and distribute, with an explicit patent grant. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
