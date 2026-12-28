---
name: Block Reference
description: How the Tessera block language works — block kinds, ports, audiences, closure, AppSpec, custom blocks and overrides. Load before designing or validating a Tessera project.
---

# Tessera — Block Reference

Tessera apps are described as a **contract** (`TesseraProject`), validated against
`tessera-schema`, and turned into code by the deterministic compiler
(`src/lib/compile.ts`). Agents only ever produce **structured data** in the schema
shape — never raw code strings. *The LLM proposes, the compiler disposes.*

## The contract

`TesseraProject` = `schemaVersion`, `brief`, `app`, `blocks`, `tuning`, `design`,
`config`, `tests`, `context`. Draft sources: `packages/tessera-schema/src/`.

| Section | Written by | Notes |
|---|---|---|
| `brief` | developer | idea, problem, audience, directionCount (0–5) |
| `app` (`AppSpec`) | agent | content + rules: copy, items, fields, storage, processing, io, output, theme, motif |
| `blocks` | developer | `custom` blocks, `overrides`, `enabled` toggles, `removed` ids |
| `tuning` | developer | 8 sliders, 0–100 |
| `design` | developer | designId + colour/inspiration hints |
| `config` | shared | AI proposes keys from blocks; developer edits win |
| `tests` | shared | generated defaults + developer edits; runMode `demand`/`deploy`/`both` |
| `context` | developer | attachments (files/images, `role: design` = UI references) + links |

## Blocks

A block is a stripped-down MVP component that makes the app work on one machine.
There are **four kinds**:

- **interface** — the external boundary: an audience + channel with in/out ports.
- **processor** — the app's logic (internal in → internal out).
- **store** — persistence (internal write / read).
- **modifier** — a non-functional aspect wrapped around another port.

**Input and output are not blocks** — they are `direction` (`in`/`out`) on a port.

**Audiences** (external ports only): `human`, `program`, `agent`, `message`.
**Lanes** (graph placement): `interfaces`, `loop`, `modifiers`.

### Ports

```
{ name, direction: "in" | "out", type, boundary: "internal" | "external",
  audience?, channel? }
```

- External ports **must** have an `audience`; internal ports must not.
- Interface blocks **must** have an `audience`; non-interface blocks must not.

### Built-in blocks (registry: `json-schema/registry.json`)

| key | kind | audience | ports |
|---|---|---|---|
| `ui` | interface | human | in submit:FormValues · out result:Result |
| `api` | interface | program | in request:HttpRequest · out response:Collection \| Record |
| `mcp` | interface | agent | in call:ToolCall · out result:ToolResult |
| `io` | interface | message | in receive:Message · out send:Notification |
| `processing` | processor | — | in input:FormValues \| Request · out emit:Record |
| `storage` | store | — | in write:Record · out read:Collection |
| `cache` | modifier | — | in read:Collection · out cached:Collection |
| `queue` | modifier | — | in emit:Record · out job:Job |
| `realtime` | modifier | — | out events:RecordStream |
| `auth` | modifier | — | in request:Request · out session:Session |
| `search` | modifier | — | in keys:Query · out matches:Collection |
| `ratelimit` | modifier | — | in request:Request · out verdict:Allowed \| 429 |
| `telemetry` | modifier | — | out spans:Trace |

### Closure — the per-app minimum

There is **no fixed core list**. The core set is derived from the brief:

1. One interface per active audience: human → `ui`, message → `io`, program → `api`
   (enabled), agent → `mcp` (enabled).
2. Plus `processing` (logic) and `storage` (state) to close the loop.
3. `modifiers` are optional aspects — never core; they are switched on from the tuning
   bars (`enabled: { cache: { source: "auto" | "manual" } }`).

An API-only or agent-only app simply never gets a UI block. `removed` holds ids the
developer removed from the closure.

### Custom blocks + overrides (developer-authored)

- `blocks.custom[]` — a developer-defined block: `id` (lowercase slug), `kind`, `label`,
  `role` (functionality), optional `lane`, `audience`/`channel` (interfaces), `ports`.
- `blocks.overrides[id]` — patch an existing block's `role`, `label`, `lane`, `ports`.

AI Co-op command line (in the studio) creates these:

```
/add <interface|processor|store|modifier> <label> [--role "..."] [--lane interfaces|loop|modifiers]
     [--audience human|program|agent|message] [--in name:type] [--out name:type]
/move <block> <interfaces|loop|modifiers>
/role <block> <functionality…>
/port <block> <in|out> <name> <type>
/unport <block> <name>
/remove <block>
/blocks · /validate · /context · /commit [message] · /clear · /help
```

## Valid combinations (encoded in the schema)

- External ports need an `audience`; internal ports don't take one.
- Interfaces need an `audience`; non-interfaces must not have one.
- Custom block ids are unique lowercase slugs.
- Test targets must be `program` or a known block id (built-in or custom).
- `select` fields need `options`; config keys are `UPPER_SNAKE_CASE`.
- `referencePrefix` is 2–4 uppercase letters/digits; collection/field ids are
  lowercase snake_case.

## How a brief flows into a project

1. **Researcher** — brief + context → `ResearchOption[]` (2–5 clickable directions;
   0 directions compiles straight from the brief).
2. **Architect** — chosen direction / brief → `AppSpec` + block graph (closure,
   modifiers, custom blocks, overrides), validated with the schema.
3. **Tuner** — slider changes → strategy/retune proposals (deterministic structure:
   architecture, data plan, telemetry; agents fill content).
4. **Builder** — validated contract → generated app code (the only agent that writes
   code).
5. **Tester** — generates and runs test cases; reports results back into the studio.

Every change lands as a doc + history commit (orchestrator writes those itself).

## Where things live

- `packages/tessera-schema/src/` — zod contract schemas; `json-schema/` — generated JSON Schema.
- `packages/tessera-schema/examples/kiln-and-co.project.json` — sample project.
- `src/lib/compile.ts` — deterministic compiler; `src/lib/closure.ts` — closure rule.
- `src/data/blocks.ts` — runtime block registry.
