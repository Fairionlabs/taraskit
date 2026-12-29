# taraskit-orchestrator — local AI backbone

Local service between the studio and OpenCode. Wired to the studio through
`src/lib/orchestrator.ts`; the studio falls back to its scripted engine when this
service is not reachable.

- **Per-project sessions**: one session + workspace per project id — switching projects
  never drops in-flight work (multi-project goal).
- **Endpoints** (`http://127.0.0.1:4317` by default, CORS for `http://localhost:5173`):
  - `GET /health` → `{ ok, mode: 'scripted' | 'opencode', agent, workspaceRoot, projects[] }`
  - `GET /api/projects/:id/events` → SSE stream of Co-op events (`input`, `thinking`,
    `output`, `success`, `error`, `info`, `contract`, `metrics`)
  - `POST /api/projects/:id/coop` `{ command, context?, contract? }` → 202; events stream over SSE
  - `GET /api/projects/:id/session` → session state + buffered events
  - `GET /api/projects/:id/contract` → current project contract (404 if none yet)
  - `PUT /api/projects/:id/contract` `{ contract }` → writes the workspace contract file
  - `GET /api/projects/:id/models` → `{ models[], current }` for the Co-op `/models` picker
  - `GET /api/projects/:id/mcp` → `{ workspaceDir, contractFile, mcpServer, mcpConfigPath, opencodeConfigPath, config }`
    for connecting any external MCP-capable coding agent harness
  - `GET /api/projects` → `{ projects: [{ projectId, title, updatedAt, contract }] }` (workspace scan)
  - `POST /api/projects` `{ name, idea?, problem?, audience?, contract?, dir? }` → creates a workspace project
    with a valid default contract + `.mcp.json` + `opencode.jsonc` + `AGENTS.md`; with `dir` the
    workspace is created at that path (project id defaults to the folder slug) and registered
  - `POST /api/workspaces/register` `{ dir }` → registers an existing workspace folder (any path)
    so Studio can open/discover it; returns `{ projectId, workspaceDir, title, contract }`
  - `GET /api/projects/:id/health` → app health strip data; `GET/POST/DELETE /api/projects/:id/deploy` → Workers deploy/share
  - `GET/POST /api/projects/:id/history` → read/append shared `.taraskit/history.jsonl`
  - `GET/POST /api/projects/:id/tests` → read/write shared `.taraskit/tests.json`
  - `GET /api/projects/:id/code` → `{ manifest, contractHash, files[] }` (generated app code state + contents)
  - `POST /api/projects/:id/code` `{ contract? }` → 202; runs `taraskit-builder` (or scripted fallback),
    writes `<workspace>/app/` + `.taraskit/code.json`, streams `code` events
  - `GET /api/projects/:id/run` → `{ run }` (local generated-app runner state: status, port, url, logs)
  - `POST /api/projects/:id/run` `{ action: 'start' | 'stop' | 'restart' }` → starts/stops the generated app:
    Node harness (`orchestrator/runner.mjs`) imports the generated Worker, serves its frontend, proxies
    `/api/*` to the real Worker `fetch`, provides local D1 via `local-d1.js` + in-memory KV/R2/Queues,
    and binds `127.0.0.1` on a free port; returns `{ ok, run }`
  - `GET /api/projects/:id/run/tests` → last generated-app test run (`.taraskit/app-tests.json`)
  - `POST /api/projects/:id/run/tests` → runs `app/tests/*.test.mjs` (or `package.json` test script) with
    `node --test --test-reporter=junit` against the generated app and returns `{ ok, run }` (results,
    pass/fail/skipped, output, command)
  - `POST /api/design/reference` `{ url }` → fetches a shared inspiration page and returns
    `{ ok, url, host, title, description, themeColor, colors[], fonts[], layoutGuess, profile }`
  - `POST /api/projects/:id/reset` → clears session events + OpenCode session id
- **Modes**:
  - scripted: deterministic thinking/output events — offline + testable.
  - opencode: used automatically when the `opencode` CLI is on PATH (unless
    `TARASKIT_OPENCODE=off`). Spawns `opencode run --agent taraskit-coop --format json` in the
    project workspace; OpenCode slash commands (`/help`, `/new`, `/sessions`, `/status`,
    `/models`, `/agents`, `/btw`, `/init`, `/mcps`, `/skills`, `/compact`, …) are handled
    locally. Metrics are parsed from `step_finish` events; model is detected from the
    OpenCode DB when unset.
- **Workspace** (default library `~/.taraskit/projects/<projectId>`, override with `TARASKIT_WORKSPACE_ROOT`;
  CLI-created workspaces default to `./<slug>/` and are recorded in `~/.taraskit/workspaces.json`,
  override registry with `TARASKIT_WORKSPACE_REGISTRY`):
  - `.taraskit/project.json` — project contract (also passed to `taraskit-mcp` via `TARASKIT_PROJECT_FILE`)
  - `.taraskit/coop-session.json` — OpenCode session id, metrics, recent events
  - `.taraskit/code.json` + `app/` — generated app manifest (status, contract fingerprint, files, blockMap) and the real app files
  - `.taraskit/history.jsonl` — shared commit log (Studio commits with snapshot; agent commits with contract snapshot)
  - `.taraskit/tests.json` — last test run (Studio or MCP `run_tests`)
  - `opencode.jsonc` — generated OpenCode config pointing at `taraskit-mcp/dist/server.js`
  - `.mcp.json` — generic MCP config (`mcpServers.taraskit`) for any other harness
  - `AGENTS.md` — workspace guide (created if missing; never overwritten)
  - `.opencode` — symlink to the repo's agents + Block Reference skill
  - `app/` — generated app files + `code-map.json` (block id → file line ranges)
  - `.git/` — each workspace is its own git repo: initial commit on first contract write; auto-commit after AI Co-op runs, `/code` builder runs and partial timed-out progress (`.gitignore` excludes ephemeral session/env files)
- **Side-by-side watcher**: every `TARASKIT_WATCH_MS` (1500ms) for sessions with SSE subscribers,
  polls `.taraskit/project.json`, `.taraskit/code.json`, and the `app/` content hash; emits `contract`
  / `code` events when an external agent harness changes them (writes a manifest with
  `agent: 'external-agent'` if only `app/` changed).
- **Env**: `TARASKIT_ORCHESTRATOR_PORT` (4317), `TARASKIT_ORCHESTRATOR_HOST` (127.0.0.1),
  `TARASKIT_STUDIO_ORIGIN` (http://localhost:5173), `TARASKIT_AGENT` (taraskit-coop),
  `TARASKIT_MODEL`, `TARASKIT_OPENCODE=off` (force scripted), `TARASKIT_WORKSPACE_ROOT`,
  `OPENCODE_BIN`, `TARASKIT_RUN_TIMEOUT_MS` (240000), `TARASKIT_BUILD_TIMEOUT_MS` (600000),
  `TARASKIT_WATCH_MS` (1500).

```bash
cd orchestrator
npm install
npm run dev
# force offline scripted mode:
TARASKIT_OPENCODE=off npm run dev
```

Requires `taraskit-mcp` built first for OpenCode mode: `cd taraskit-mcp && npm run build`.
