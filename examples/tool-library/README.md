# Example project — Tool Library

A community tool library: members browse tools, reserve a pickup date, borrow and return items, and librarians manage inventory and overdue reminders.

- Brief: [`brief.json`](./brief.json)
- OpenCode setup prompt: [`setup-prompt.md`](./setup-prompt.md)

It exercises the full complex-app path: system blocks, App Model (entities/flows/views/roles/jobs/integrations), project-specific AI tests, design directions, D1-target codegen and per-project git commits.

## 1. Prerequisites (once)

```bash
cd /home/rasha/tessera
# MCP server used by OpenCode (already built if you ran Phase C, rebuild after changes)
cd taraskit-mcp && npm run build && cd ..

# Terminal 1 — local orchestrator (opencode mode when `opencode` is on PATH)
cd /home/rasha/tessera/orchestrator && npm run dev

# Terminal 2 — Studio (optional, to watch the project live)
cd /home/rasha/tessera && npm run dev
```

## 2. Create the workspace from the command line

By default the workspace is created in the current directory. Pass `--dir <path>` for a custom location or `--library` to keep the old `~/.taraskit/projects/<projectId>` location.

In a new terminal:

```bash
cd /home/rasha/tessera
npm run taraskit -- new "Tool Library" --brief examples/tool-library/brief.json
```

The workspace is created in the current directory (`./tool-library/`). `cd` into it:

```bash
cd tool-library
```

The workspace already has `.taraskit/project.json` (the brief), `opencode.jsonc` (registers the `taraskit` MCP server), `.mcp.json`, `AGENTS.md` and a `.opencode` link to the TarasKit agents/skill.

Verify OpenCode sees the MCP server:

```bash
opencode mcp list
```

## 3. Build the blueprint with command-line OpenCode (not Studio Co-Op)

Run the `taraskit-coop` agent directly in the workspace with the setup prompt:

```bash
opencode run --agent taraskit-coop --auto "$(cat /home/rasha/tessera/examples/tool-library/setup-prompt.md)"
```

Or open the interactive OpenCode TUI and paste the contents of `setup-prompt.md`:

```bash
opencode
```

The agent uses the `taraskit` MCP tools to replace the draft AppSpec, build blocks/connections/constraints, author the App Model, write design directions and project-specific tests, then validates + compiles.

## 4. Generate the app code

From the workspace, run the whole-project builder:

```bash
node /home/rasha/tessera/scripts/taraskit.mjs code
```

(Or from the repo root: `npm run taraskit -- code <projectId>`.)

The orchestrator runs `taraskit-builder`, writes the app into `app/` (frontend, backend Worker + D1, schema, shared, `app/tests/*.test.mjs`), updates `.taraskit/code.json` + `app/code-map.json`, and commits to the workspace git repo.

If you prefer OpenCode directly for code too, keep Studio open (so the workspace watcher updates the manifest) and run:

```bash
opencode run --agent taraskit-builder --auto "Scaffold the whole app from the current blueprint in .taraskit/project.json into ./app/ in place (never delete app/), implement the App Model, D1 schema + Worker + local D1 adapter, role-aware frontend views, and generated tests covering tests.cases; refresh app/code-map.json and README."
```

## 5. Verify

```bash
# Generated app tests (Node 22+, no install needed)
cd app && node --test tests/*.test.mjs

# Workspace git history (initial brief + AI setup + code commits)
git log --oneline --decorate

# Back to Studio: the project appears in the Project menu automatically.
# Open it → Program graph, Preview, Designs, Tests, App code, History.
```

## 6. Iterate from the command line

Ask the OpenCode agent for a change in the workspace, then align the code:

```bash
opencode run --agent taraskit-coop --auto "Add a tool waitlist flow with a test for it, keep everything else in place."
node /home/rasha/tessera/scripts/taraskit.mjs code
```

Editing or adding a test flips the blueprint fingerprint → Studio shows **Code not aligned** → `taraskit code` updates the app in place.
