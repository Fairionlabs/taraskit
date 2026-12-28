# tessera-orchestrator — local AI backbone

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
  - `POST /api/projects/:id/reset` → clears session events + OpenCode session id
- **Modes**:
  - scripted: deterministic thinking/output events — offline + testable.
  - opencode: used automatically when the `opencode` CLI is on PATH (unless
    `TESSERA_OPENCODE=off`). Spawns `opencode run --agent tessera-coop --format json` in the
    project workspace; OpenCode slash commands (`/help`, `/new`, `/sessions`, `/status`,
    `/models`, `/agents`, `/btw`, `/init`, `/mcps`, `/skills`, `/compact`, …) are handled
    locally. Metrics are parsed from `step_finish` events; model is detected from the
    OpenCode DB when unset.
- **Workspace** (default `~/.tessera/projects/<projectId>`, override with `TESSERA_WORKSPACE_ROOT`):
  - `.tessera/project.json` — project contract (also passed to `tessera-mcp` via `TESSERA_PROJECT_FILE`)
  - `.tessera/coop-session.json` — OpenCode session id, metrics, recent events
  - `opencode.jsonc` — generated config pointing at `tessera-mcp/dist/server.js`
  - `.opencode` — symlink to the repo's agents + Block Reference skill
- **Env**: `TESSERA_ORCHESTRATOR_PORT` (4317), `TESSERA_ORCHESTRATOR_HOST` (127.0.0.1),
  `TESSERA_STUDIO_ORIGIN` (http://localhost:5173), `TESSERA_AGENT` (tessera-coop),
  `TESSERA_MODEL`, `TESSERA_OPENCODE=off` (force scripted), `TESSERA_WORKSPACE_ROOT`,
  `OPENCODE_BIN`, `TESSERA_RUN_TIMEOUT_MS` (240000).

```bash
cd orchestrator
npm install
npm run dev
# force offline scripted mode:
TESSERA_OPENCODE=off npm run dev
```

Requires `tessera-mcp` built first for OpenCode mode: `cd tessera-mcp && npm run build`.
