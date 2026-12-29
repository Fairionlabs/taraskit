---
name: Block Reference
description: How the TarasKit block language works — block kinds, ports, audiences, closure, AppSpec, custom blocks and overrides. Load before designing or validating a TarasKit project.
---

# TarasKit — Block Reference

TarasKit apps are described as a **contract** (`TarasKitProject`), validated against
`taraskit-schema`, and turned into code by the deterministic compiler
(`src/lib/compile.ts`). Agents only ever produce **structured data** in the schema
shape — never raw code strings. *The LLM proposes, the compiler disposes.*

## The contract

`TarasKitProject` = `schemaVersion`, `brief`, `app`, `blocks`, `tuning`, `design`,
`config`, `tests`, `context`. Draft sources: `packages/taraskit-schema/src/`.

| Section | Written by | Notes |
|---|---|---|
| `brief` | developer | idea, problem, audience, directionCount (0–5) |
| `app` (`AppSpec`) | agent | content + rules: copy, items, fields, storage, processing, io, output, theme, motif |
| `blocks` | developer | `custom` blocks, `overrides`, `enabled` toggles, `removed` ids |
| `tuning` | developer | 8 sliders, 0–100 |
| `design` | developer | designId + colour/inspiration hints |
| `config` | shared | AI proposes keys from blocks; developer edits win |
| `tests` | shared | starts empty for new projects; AI writes project-specific cases from the brief via `set_tests`; developer edits win; runMode `demand`/`deploy`/`both` |
| `context` | developer | attachments (files/images, `role: design` = UI references) + links |

## Blocks

A block is a component of the app or of the system it runs on. There are **five kinds**:

- **interface** — the external boundary: an audience + channel with in/out ports.
- **processor** — the app's logic / a service (internal in → internal out).
- **store** — persistence (internal write / read).
- **modifier** — a non-functional aspect wrapped around another port or block.
- **dependency** — a shared package / library imported by other blocks (npm, workspace package).

**Input and output are not blocks** — they are `direction` (`in`/`out`) on a port.

**Audiences** (external ports only): `human`, `program`, `agent`, `message`.
**Lanes** (graph placement): `interfaces`, `loop`, `modifiers`.

### Ports

```
{ name, direction: "in" | "out", type, boundary: "internal" | "external",
  audience?, channel?, protocol? }
```

`protocol` names the wire on a port (`REST`, `SQL`, `import`, `event`, `MCP`…).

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
  `role` (functionality), optional `lane`, `audience`/`channel` (interfaces), `ports`,
  plus system fields: `runtime`, `hosting`, `runtimeSource`, `owns[]`, `rules[]`,
  `parent?`, `appliesTo[]` (modifier targets), `contracts[]` (`{name, input?, output?, behavior?}`).
- `blocks.overrides[id]` — patch an existing block's `role`, `label`, `lane`, `ports`,
  `runtime`, `hosting`, `owns`, `rules`.
- `blocks.connections[]` — explicit links: `{ from: "block.port" | "block", to, protocol?, note? }`.
- `blocks.constraints[]` — system-level rules (e.g. "Database access only through backend").

### System blocks (multi-part systems)

A complex brief (multi-tenant, frontend + backend, external database, shared package,
jobs…) is described by a small set of **system blocks** on top of the closure:

- frontend → `interface` (human) with `runtime: "React"`, `hosting: "Cloudflare Pages"`
- backend → `processor` with `runtime: "Node.js"`, `hosting: "Cloudflare Workers"`,
  `owns`, `rules`
- database → `store` with `runtime: "PostgreSQL"`, `hosting: "External provider"`
- shared package → `dependency` with `runtime: "TypeScript"`, `hosting: "npm library"`
- multi-tenancy → `modifier` with `appliesTo: ["backend", "database"]` + `rules`
- children → `parent: "backend"` (e.g. Authentication, Tenant resolution, Authorization)

Runtime/hosting are **recommended from the tuning bars** (`recommendedRuntime`) unless
the developer sets them; changing runtime updates config keys and makes generated code
**Code not aligned**. **System blocks are the single source of truth** once present: the
compiler derives the `taraskit.tsr` target, strategy/data plan and config keys from the
resolved blocks (SQLite · Cloudflare D1 store → `D1_DATABASE_ID`, external PostgreSQL →
`DATABASE_URL`; tuning heuristics only fill simple apps without system blocks). Connections
carry the protocol; constraints state boundaries. The compiler emits system blocks,
connections and constraints into `taraskit.tsr`.

AI Co-op command line (in the studio) creates these:

```
/add <interface|processor|store|modifier|dependency> <label> [--role "..."] [--lane interfaces|loop|modifiers]
     [--audience human|program|agent|message] [--runtime "..."] [--hosting "..."]
     [--owns a,b] [--rule "..."] [--parent id] [--applies-to a,b] [--in name:type] [--out name:type]
/connect <from> <to> [protocol]
/constraint <rule>
/runtime <block> <runtime> [| hosting]
/system
/move <block> <interfaces|loop|modifiers>
/role <block> <functionality…>
/port <block> <in|out> <name> <type>
/unport <block> <name>
/remove <block>
/blocks · /validate · /context · /commit [message] · /clear · /help
```

MCP equivalents: `add_block` (system fields), `connect_blocks`, `remove_connection`, `add_constraint`, `remove_constraint`,
`set_runtime`, `update_block`, `remove_block`, `validate`, `compile`.

**Code ownership rule:** every code file belongs to a block in `app/code-map.json`.
Cross-cutting modifiers (telemetry, ratelimit, queue, auth, cache…) are implemented inside
the deployable folder where they run (e.g. `backend/telemetry.js`) but are **owned by the
modifier block id** in `code-map.json` — not by `backend`. Only project-level docs and
deploy config (`README.md`, `package.json`, `wrangler.jsonc`, `code-map.json`) are
unmapped; the orchestrator flags any other file as an orphan.

**Code alignment rule:** agents change the blueprint and update `app/` **in place** in
the same run — never delete `app/` or rebuild from scratch. `/code` aligns existing code
by evaluating the blueprint against it and editing only what changed.

## App Model (behaviour inside blocks)

The App Model is the application behaviour layer, attached to the coarse blocks:
`blocks.model` = `{ entities, flows, views, roles, jobs, integrations }`.

- **entities** (Store): `{ id, name, fields[], tenantScoped? }`; field types `text | number |
  boolean | date | enum | relation | json | email | tel`; `relation` fields point at another
  entity (`{ entity, kind: "one" | "many" }`).
- **flows** (Logic): `{ id, label, input?, steps[], output? }`; step ops `validate | compute |
  read | create | update | delete | emit | notify | call | wait`, with optional `when`,
  `entity`, `fields`, `field`, `value`, `target`.
- **views** (UI): `{ id, label, kind: "form" | "list" | "detail" | "dashboard", entity?,
  fields?, roles?, actions? }`.
- **roles** (Auth): `{ id, name, views?, actions?, rules? }` (enables `auth` when present).
- **jobs** (Queue): `{ id, label, trigger: "schedule" | "event" | "webhook", schedule?,
  event?, flow }` (enables `queue` when present).
- **integrations**: `{ id, label, provider, envKey?, flow? }`.

Simple apps don't need a model — the compiler derives one from `AppSpec` (one entity from
`storage`, a submit flow, a form view, a `public` role, email integration when io exists).
Write/update it with MCP `set_model`; validate with `validate`. The compiler attaches
entities to store blocks, flows to processor blocks, views to human interfaces, roles to
Auth, jobs to Queue and prints them in the blueprint.

## Tests

`tests.cases` is the project’s test intent. New projects start with **no tests** — the AI
writes 4–10 project-specific cases from the brief and model during setup with MCP
`set_tests` (entities/fields, flows, roles/permissions, validation, jobs/integrations),
and updates them when behavior changes. Never add generic boilerplate tests; every
project is unique. Developers can edit/add/remove cases in the Test Designer. Test cases
are part of the contract fingerprint: changing them makes generated app code **Code not
aligned**, and `/code` updates `app/tests/*.test.mjs` to match.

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

- `packages/taraskit-schema/src/` — zod contract schemas; `json-schema/` — generated JSON Schema.
- `packages/taraskit-schema/examples/kiln-and-co.project.json` — sample project.
- `src/lib/compile.ts` — deterministic compiler; `src/lib/closure.ts` — closure rule.
- `src/data/blocks.ts` — runtime block registry.
