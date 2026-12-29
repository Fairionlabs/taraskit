# Plan — Wiring OpenCode as TarasKit's Real AI Backbone

Updated: Sun Dec 27 2026
Status: decided (MVP) · sandbox = Cloudflare Sandbox SDK, deploy = Cloudflare Workers

## Goal

Replace the scripted "AI" stubs with real agents, using **OpenCode** (MIT, TypeScript)
as the backbone harness, while keeping the studio deterministic where determinism
matters. Add a safe execution path so generated apps actually run **before deploy**.

## Product shape (decisions, 2026-12-28)

- **Local-first app**: the studio, the orchestrator and OpenCode all run on the
  developer's machine. No cloud account is needed to build; Cloudflare is used only
  for sandboxes and deploy/share.
- **Multi-project is a first-class goal**: the developer can keep several projects and
  **switch between them while work is in flight**. The orchestrator keeps a per-project
  session + workspace (`sessionId` per project), so switching never drops an agent run
  or loses context; the Project menu lists projects (already in the studio) and switching
  restores that project's snapshot, history and Co-op session.
- **Desktop app beyond the MVP**: the MVP stays a local web app — one command starts the
  orchestrator + studio on `localhost`. Post-MVP, **Tauri** is the choice for a desktop
  wrapper (small binary, reuses the same local orchestrator as a sidecar, keeps secrets
  local) over Electron (heavy) — and the local-web path stays supported so nothing is
  locked to the wrapper.

## Core principle: LLM proposes, compiler disposes

- **Agents produce structured data** (`AppSpec`, block choices, test cases) — never raw code strings.
- **The deterministic compiler** (`src/lib/compile.ts`) turns validated data into code.
- **A validation tool** rejects anything outside the block schema.

The LLM can never emit a broken block graph, because it can only emit what the
schema allows.

---

## Phase 0 — Make the block language machine-readable (before touching OpenCode)

Three design artifacts: the **schema**, the **Block Reference**, and the **shared package**.

1. **Schema (`taraskit-schema`)** — the contract for what a developer or agent may
   specify. Modeled on the v2 block language, not the old fixed core list:
   - **`AppSpec`** — the app's content + rules: copy, items, form fields, storage,
     processing, io, output, theme/motif.
   - **Blocks** — the v2 model:
     - `BlockKind`: `interface | processor | store | modifier`
     - `Audience`: `human | program | agent | message`; `LaneId`: `interfaces | loop | modifiers`
     - `BlockPort`: `name`, `direction` (in/out), `type`, `boundary` (internal/external),
       optional `audience` + `channel` for external ports
     - Block definition (built-in or `CustomBlock`): kind, label, role/functionality,
       lane, audience?, ports
     - `BlockOverride`: developer edits to a block (role, label, lane, ports)
     - `BlockKey` is a string id — known built-ins come from a registry; custom ids
       follow a slug rule
   - **Closure**: the per-app minimum core set derived from the brief — interfaces for
     the app's audiences + processor + store. No fixed core list; modifiers
     (cache, queue, realtime, auth, search, ratelimit, telemetry) are optional aspects.
   - **Tuning + context**: `Sliders`, `DesignHints`, `ConfigItem[]`, `TestCase[]`,
     `Attachment[]`, links.
   - **Valid combinations**: closure rule, port validity (external ports need an
     audience), interface audience required, custom-block id/label rules.
   - Delivered as zod schemas + generated JSON Schema files, with a `schemaVersion`.
   - **Compiler outputs are not part of the input contract** (they can be typed too,
     but the agent never writes them): compiled `BlockDef` (with code), `CompiledProgram`,
     `Strategy`, `ResearchOption`, `DesignTheme`. Project state (`ProjectSnapshot`,
     `CommitEntry`, `AppDoc`, `TestResult`) stays in the studio, not the schema.
   - **Authorship layers** (who writes what — the schema validates the shape regardless
     of author; the studio keeps the merge rules):
     - **Developer-authored:** brief fields, `Sliders`, `DesignHints`, context
       (`Attachment[]` + links), `CustomBlock`s, `BlockOverride`s.
     - **Agent-authored (developer steers):** `AppSpec` — derived from the brief; changed
       via the brief or AI Co-op, not edited by hand.
     - **Shared (AI proposes, developer overrides):** `ConfigItem[]` (developer edits win
       over proposals), `TestCase[]` (generated defaults + developer edits).
2. **Block Reference** — agent skill doc (`.opencode/skills/block-reference/`): what each
   block kind is, ports in/out, audiences, modifiers, closure, how a brief flows into an
   `AppSpec` + block graph, how custom blocks/overrides are authored (Co-op commands →
   structured data), valid combinations + examples.
3. **Shared package** — `taraskit-schema` imported by both the studio UI and agent
   tooling (single source of truth): exports types, validators (the runtime export
   the MCP `validate` tool calls), JSON Schemas and the schema version.

## Phase 1 — OpenCode backbone + block-aware MCP server

> **Implemented 2026-12-28 (differs from the draft below):** the orchestrator spawns
> `opencode run --agent taraskit-coop --format json` per project workspace (CLI, not
> `opencode serve`/`@opencode-ai/sdk`), handles OpenCode slash commands itself, parses
> `step_finish` metrics, and persists the contract + session under
> `~/.taraskit/projects/<projectId>/.taraskit/`. The studio connects through
> `src/lib/orchestrator.ts` (SSE) and falls back to scripted mode when offline.
> `taraskit-mcp` (12 contract tools) is registered in `opencode.jsonc`.

**Architecture (original draft):** TarasKit UI → thin Node/TS orchestrator → `opencode serve` (SDK)
→ custom agents.

1. **Orchestrator service** (new, small, local):
   - Owns the `@opencode-ai/sdk` client (talks to local `opencode serve`).
   - Maps UI events to agent prompts.
   - Streams OpenCode SSE events back to the UI (runtime log, chat, test results).
   - **Writes snapshot/history commits itself** — keep deterministic
     `src/lib/history.ts` / `src/lib/docs.ts` semantics; trigger them from real
     agent completions.
   - **Per-project sessions**: one OpenCode session + workspace per project id, so the
     developer can switch projects mid-run without losing in-flight work (multi-project goal).
2. **Custom agents** in `opencode.jsonc`:
   - `taraskit-researcher` — brief → 2–4 `ResearchOption`s (real web search on
     current libs/tech via a search MCP).
   - `taraskit-architect` — chosen direction → `AppSpec` + booster set.
   - `taraskit-tuner` — slider changes → strategy/retune proposals.
   - `taraskit-builder` — validated spec → generated app code (the only agent
     that writes code).
   - `taraskit-tester` — generates and runs test cases, reports back.
3. **`taraskit-mcp` server** — agents manipulate blocks as first-class tools
   instead of editing files blindly:
   - `get_project` / `get_spec` — current brief, context, attachments.
   - `list_blocks` / `update_block` / `add_block` / `add_modifier` / `remove_block` —
     mutate the graph through the schema (custom blocks + overrides included).
   - `validate` — zod validation; errors returned to the agent to fix.
   - `compile` — runs the real `compile.ts`; returns `taraskit.tsr` + code.
   - `run_tests`, `commit_snapshot`.
4. **Skills**: the Phase 0 Block Reference loads into every session so all agents
   share the same understanding.

**Stub → agent mapping:**

| Stub (current) | Real replacement |
|---|---|
| `src/lib/research.ts` | `taraskit-researcher` + search MCP |
| `src/data/templates.ts` (spec presets) | `taraskit-architect` |
| `src/lib/strategy.ts` | stays deterministic; agents fill content, sliders drive structure |
| `src/lib/tests.ts` | `taraskit-tester` |
| `src/lib/assistant.ts` | AI Co-op session agent (command line + context) |
| `src/lib/history.ts` / `docs.ts` | orchestrator triggers them on agent completions |

## Phase 2 — Running the app before deploy (real live stage)

Four tiers, in order:

1. **Browser interpreter (start here)** — extend `src/lib/runtime.ts` into a
   sandboxed iframe/worker executing the `CompiledProgram` deterministically.
   Zero infra, instant preview. Default.
2. **Ephemeral sandbox per smoke test (MVP: Cloudflare Sandbox SDK)** — when the
   tester agent must verify the *real generated app*: orchestrator spins an
   isolated Cloudflare Sandbox, installs the app, runs the test pipeline,
   streams logs into the Test Bench, tears it down. (Docker locally stays a
   documented fallback for offline/dev use.)
3. **Deploy path (MVP: Cloudflare Workers)** — generated apps compile to
   Cloudflare Workers; the UI / REST API / MCP output targets map onto Workers
   routes directly: `wrangler dev` inside the sandbox = dress rehearsal;
   `wrangler deploy` = ship. Keeping the compiler's target abstraction means
   other targets can be added later without rework.
4. **Share a preview (Cloudflare Workers — not Pages)** — the developer can view
   the generated UI and send a link to someone else without owning a domain:
   - **Why Workers, not Pages:** Pages projects lean on DNS/custom-domain setup
     and can fail to resolve before a domain is attached. Workers ships a working
     `https://<worker>.<account-subdomain>.workers.dev` URL out of the box — no
     domain, no DNS records, no Pages project needed. A custom domain can be
     attached later to the same Worker.
   - **Flow:** a **Share** action (Preview / Designs) asks the orchestrator to
     compile the current program into one Worker bundle (static UI assets +
     `/api/v1/*` + `/mcp` routes when those interfaces exist) and deploy it with
     a generated name (`taraskit-<project-slug>-<shortid>`). The studio shows the
     public `workers.dev` URL with copy button; share metadata (URL, worker name,
     time, revision) is recorded as a doc + history commit.
   - **Preview vs ship:** each share is an immutable preview deployment (Worker
     version); re-sharing updates the same Worker name so the link stays stable.
     A share can be torn down from the studio or auto-expired after N days.
     "Ship" reuses the same path with a production name.
   - **Config / secrets:** Config keys map onto Worker vars/secrets at deploy time
     (values are never stored in TarasKit); if the Auth block is present it gates
     the routes; Cloudflare Access can wrap a private preview later.
   - **Prerequisites / guardrails:** one Cloudflare account with a `workers.dev`
     subdomain; auth via `wrangler login` or a scoped `CLOUDFLARE_API_TOKEN`;
     deploys happen only on explicit Share click; deploy logs stream into the
     AI Co-op / Test Bench; free-tier limits noted in the UI.

## Phase 3 — Real research

The researcher agent gets a web-search MCP tool plus a scout subagent; findings
land in the existing docs folder as real `research` docs (which already feed
chat context).

---

## Build order

| Step | Deliverable |
|---|---|
| 1 | `taraskit-schema` package + Block Reference + JSON Schemas (Phase 0 design first) |
| 2 | Orchestrator (per-project sessions) + OpenCode (`opencode run` CLI) + researcher agent (swap `research.ts`) |
| 3 | `taraskit-mcp` + architect agent (swap spec generation) |
| 4 | Browser interpreter preview |
| 5 | Sandbox + tester agent |
| 6 | Builder agent + deploy target |
| 7 | Share preview — one-click Workers deploy → public `*.workers.dev` link |

Each step leaves the studio fully working — every scripted stub stays until its
real replacement passes the existing e2e suite (`npm run test:e2e`).

## Decisions (MVP, 2026-12-27)

1. **Execution sandbox: Cloudflare Sandbox SDK** — Docker stays a documented
   fallback only.
2. **Deploy target: Cloudflare Workers** — UI / REST API / MCP outputs compile
   straight to Workers routes; target abstraction keeps future ports open.
3. **Preview sharing: Cloudflare Workers only (no Pages)** — `*.workers.dev`
   gives a shareable URL with no domain/DNS setup; Pages is ruled out for the
   MVP because of its DNS/custom-domain friction. Custom domains are an optional
   later attachment to the same Worker.
