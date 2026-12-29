# taraskit-schema — draft (Phase 0)

The **contract** for what a developer or an agent may specify for one TarasKit
project. This is a draft for review — nothing in the app imports it yet.

## What's in the contract

`TarasKitProject` (`src/project.ts`) = everything the compiler consumes:

| Section | Schema | Authorship |
|---|---|---|
| `brief` | `BriefSchema` | **Developer** — idea, problem, audience, directionCount 0–5 |
| `app` | `AppSpecSchema` | **Agent** — derived from the brief; developer steers via brief / AI Co-op |
| `blocks` | `BlockStateSchema` | **Developer** — `custom` blocks, `overrides`, `enabled` toggles (api/mcp/modifiers), `removed` |
| `tuning` | `SlidersSchema` | **Developer** — the 8 bars (0–100) |
| `design` | `DesignStateSchema` | **Developer** — designId + colour/inspiration hints; **Agent** — `directions` (distinct concepts/palettes/layouts); `references` = extracted cues from links/images |
| `config` | `ConfigItemSchema[]` | **Shared** — AI proposes from blocks; developer adds/edits/removes (edits win) |
| `tests` | `TestStateSchema` | **Shared** — generated defaults + developer edits; pipeline `demand`/`deploy`/`both` |
| `context` | `ContextSchema` | **Developer** — attachments (files/images, `role: design` for references) + links |

Not in the contract (compiler outputs / studio state): compiled `BlockDef` with
generated code, `CompiledProgram`, `Strategy` (production plan), `ResearchOption`,
`DesignTheme`, `ProjectSnapshot`, `CommitEntry`, `AppDoc`, test results.

## Files

```
src/
  primitives.ts   BlockKey (slug), BlockKind, Audience, LaneId, BlockPort (direction lives on the port)
  app-spec.ts     FieldSpec, ItemSpec, storage, processing, io, output, theme, motif
  blocks.ts       CustomBlock, BlockOverride, BlockState + the built-in block registry (13 blocks)
  project.ts      Brief, Sliders, DesignHints, DesignDirection, ReferenceCue, ConfigItem, TestCase, Attachment, TarasKitProject
  index.ts        re-exports
scripts/
  build-json-schema.ts   zod → JSON Schema (draft 2020-12)
  check-sample.ts        validates the sample project against the schema
json-schema/
  project.schema.json    full contract; plus app-spec, block, block-override, block-state,
                         block-registry, brief, sliders, design-hints, config-item,
                         test-case, attachment, port
  registry.json          built-in block registry (key, kind, lane, audience, ports)
examples/
  kiln-and-co.project.json   the starter sample project (Kiln & Co.) in contract shape
```

## Rules encoded in the schema

- `BlockKey` is a lowercase slug — built-in ids (`ui`, `io`, `storage`, `processing`,
  `api`, `mcp`, `cache`, `queue`, `realtime`, `auth`, `search`, `ratelimit`, `telemetry`)
  plus custom ids.
- **Ports carry direction** (`in`/`out`); blocks are `interface | processor | store | modifier`.
- External ports and interface blocks need an `audience`; internal ports don't take one.
- `select` fields need `options`; `config` keys are `UPPER_SNAKE_CASE`; test targets must be
  `program` or a known block id; custom block ids must be unique.
- `schemaVersion` is literal `0.1.0` — bump on breaking changes.

## What developer edits look like

A custom block + an override in `blocks`:

```json
"blocks": {
  "custom": [
    {
      "id": "pdf-export",
      "kind": "modifier",
      "label": "PDF export",
      "role": "Renders a PDF receipt",
      "lane": "modifiers",
      "ports": [
        { "name": "file", "direction": "out", "type": "File", "boundary": "internal" }
      ]
    }
  ],
  "overrides": {
    "storage": {
      "role": "Persists bookings with an audit trail",
      "lane": "loop",
      "ports": [
        { "name": "write", "direction": "in", "type": "Record", "boundary": "internal" },
        { "name": "read", "direction": "out", "type": "Collection", "boundary": "internal" },
        { "name": "audit", "direction": "in", "type": "AuditLog", "boundary": "internal" }
      ]
    }
  },
  "enabled": { "cache": { "source": "auto" } },
  "removed": []
}
```

## Commands

```bash
cd packages/taraskit-schema
npm install                                   # zod only
npm run schema:json                           # regenerate json-schema/*
node --experimental-strip-types scripts/check-sample.ts   # validate the sample
```
