# TarasKit — workspace

This repository **is a TarasKit workspace**. It holds the blueprint for TarasKit itself and the product source in `app/`.

- **`.taraskit/project.json`** — the blueprint (source of truth). Edit it through the `taraskit` MCP tools, not by hand.
- **`app/`** — the TarasKit product source: Studio UI, local orchestrator, MCP server, CLI, schema, tests, docs and examples.
- **`app/code-map.json`** — maps every block to its files and line ranges.
- **`docs/`** — workspace notes, logs and drafts (e.g. `docs/blog/`).
- **`AGENTS.md`**, **`opencode.jsonc`**, **`.mcp.json`** — workspace agent + MCP configuration.

## Quick start

```bash
cd app
npm install
npm run dev
```

Open **http://localhost:5173**.

- Product README: [`app/README.md`](app/README.md)
- Studio guide: [`app/docs/studio-guide.md`](app/docs/studio-guide.md)
- Open format spec: [`app/spec/README.md`](app/spec/README.md)

## Real AI (optional)

```bash
# terminal 1 — build the MCP server once (or after changes)
cd app/taraskit-mcp && npm install && npm run build

# terminal 2 — local AI backbone
cd app/orchestrator && npm install && npm run dev

# terminal 3 — Studio
cd app && npm run dev
```

The workspace MCP config points at `app/taraskit-mcp/dist/server.js` and `.taraskit/project.json` using relative paths.

## Tests

```bash
cd app
npm test          # node --test (blueprint, compiler, MCP, orchestrator, codegen, runner, CLI)
npm run test:e2e  # Playwright
npm run build     # type-check + bundle + inline into dist/index.html
```

## How this repo dogfoods TarasKit

TarasKit is developed with TarasKit:

1. The blueprint in `.taraskit/project.json` describes the product's blocks, model, design, config and tests.
2. AI agents (Co-op or any MCP-capable coding agent) change the blueprint through the `taraskit` MCP tools.
3. `/code` updates `app/` in place from the blueprint — never from scratch.
4. `app/code-map.json` keeps every code file owned by a block, so you can see what changed and what it impacts.

## License

Apache-2.0 © Fairion Labs. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
