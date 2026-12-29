# Tessera format

The open format is the **workspace**: one folder per app that any client (Studio, CLI, MCP
agent, or your own tool) can read and write.

```
<workspace>/
  .tessera/
    project.json            canonical blueprint contract (versioned JSON Schema)
    aligned-contract.json   last contract the generated code was aligned to
    code.json               generated-app manifest (status, contractHash, files, blockMap, modelMap)
    tests.json              shared blueprint test results
    app-tests.json          last generated-app test run
    history.jsonl           shared commit log
    deploy.json             last Workers deploy/share state
  app/                      generated app (frontend/backend/database/shared/tests…)
    code-map.json           block id → file + 1-based line ranges (metadata only)
  opencode.jsonc            OpenCode config registering tessera-mcp for this workspace
  .mcp.json                 generic MCP config for other harnesses
  AGENTS.md                 workspace guide
  .git/                     workspace git repo
```

## Contract format
`project.json` is a `TesseraProject` JSON document validated by
`packages/tessera-schema` (schema `0.2.0`; legacy `0.1.0` accepted). Sections:
`brief`, `app`, `blocks` (`custom`, `overrides`, `enabled`, `removed`, `connections`,
`constraints`, `model`), `tuning`, `design`, `config`, `tests`, `context`.

- JSON Schema: `packages/tessera-schema/json-schema/project.schema.json`
- Zod source: `packages/tessera-schema/src/project.ts`
- Reference contracts: `packages/tessera-schema/examples/`
- Studio guide (how everything flows): `docs/studio-guide.md`

## Compatibility rules
- `schemaVersion` is part of the contract; tools reject unknown major versions and migrate
  legacy shapes on read.
- `app/code-map.json` is metadata only; `app/` is always one whole project.
- Code alignment is the manifest's `contractHash` compared to the canonical contract
  fingerprint; any blueprint/design/test/config change marks code **not aligned**.
- Workspace paths are portable: `tessera new` creates `./<slug>/` by default; register any
  existing workspace path with `POST /api/workspaces/register` or **Open project… → Open workspace folder**.
