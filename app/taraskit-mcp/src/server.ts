import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AppModelSchema,
  AppSpecSchema,
  DesignDirectionSchema,
  TestCaseSchema,
  TarasKitProjectSchema,
  type BlockPort,
  type CustomBlock,
  type TarasKitProject,
} from '../../packages/taraskit-schema/src/index.ts';
import { compileProgram } from '../../src/lib/compile.ts';
import { buildTests } from '../../src/lib/tests.ts';
import { validateSystem } from '../../src/lib/system.ts';
import { summarizeContractChanges } from '../../src/lib/code.ts';

// Back-compat: accept legacy TESSERA_* env names for one release.
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('TESSERA_') && value !== undefined) {
    const next = `TARASKIT_${key.slice('TESSERA_'.length)}`;
    if (process.env[next] === undefined) process.env[next] = value;
  }
}

/**
 * TarasKit MCP server (Phase 1).
 *
 * Gives OpenCode agents first-class TarasKit tools instead of blind file edits:
 * the project contract is a JSON file in the workspace (`TARASKIT_PROJECT_FILE`
 * or `./.taraskit/project.json`). Every mutation is validated; compile + tests
 * run the real deterministic engine from `src/lib/`.
 */

let projectFile =
  process.env.TARASKIT_PROJECT_FILE && process.env.TARASKIT_PROJECT_FILE.trim()
    ? resolve(process.env.TARASKIT_PROJECT_FILE)
    : resolve(process.cwd(), '.taraskit', 'project.json');
if (!existsSync(projectFile) && projectFile.endsWith('/.taraskit/project.json')) {
  const legacy = projectFile.replace('/.taraskit/', '/.tessera/');
  if (existsSync(legacy)) projectFile = legacy;
}
const historyFile = join(dirname(projectFile), 'history.jsonl');
const alignedContractFile = join(dirname(projectFile), 'aligned-contract.json');
const testsFile = join(dirname(projectFile), 'tests.json');

const MODIFIER_KEYS = ['cache', 'queue', 'realtime', 'auth', 'search', 'ratelimit', 'telemetry'] as const;
const OPTIONAL_KEYS = ['api', 'mcp', ...MODIFIER_KEYS] as const;

function readRaw(): TarasKitProject {
  if (!existsSync(projectFile)) {
    throw new Error(`No project contract at ${projectFile} (set TARASKIT_PROJECT_FILE or write .taraskit/project.json)`);
  }
  return JSON.parse(readFileSync(projectFile, 'utf8')) as TarasKitProject;
}

function writeRaw(project: TarasKitProject) {
  mkdirSync(dirname(projectFile), { recursive: true });
  writeFileSync(projectFile, `${JSON.stringify(project, null, 2)}\n`);
}

function checkProject(project: unknown) {
  return TarasKitProjectSchema.safeParse(project);
}

function slugify(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || `block-${Date.now().toString(36)}`
  );
}

function ok(data: unknown) {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: 'text' as const, text }] };
}

function fail(message: string, details?: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify({ ok: false, error: message, ...(details ? { details } : {}) }, null, 2) }],
    isError: true,
  };
}

function compile(project: TarasKitProject) {
  const optional: Record<string, { source: 'auto' | 'manual' }> = {};
  for (const [key, value] of Object.entries(project.blocks.enabled ?? {})) {
    if (value) optional[key] = { source: value.source };
  }
  return compileProgram(
    project.app,
    project.brief.idea,
    project.tuning,
    optional,
    project.blocks.removed ?? [],
    1,
    Date.now(),
    project.blocks.custom ?? [],
    project.blocks.overrides ?? {},
    project.blocks.connections ?? [],
    project.blocks.constraints ?? [],
    project.blocks.model,
  );
}

function portFor(kind: CustomBlock['kind'], port: BlockPort, audience?: BlockPort['audience']): BlockPort {
  if (kind === 'interface') {
    return { ...port, boundary: 'external', audience: port.audience ?? audience ?? 'program', channel: port.channel ?? 'custom' };
  }
  const { audience: _dropAudience, channel: _dropChannel, ...rest } = port;
  return { ...rest, boundary: 'internal' };
}

const PortInput = z.object({
  name: z.string().min(1),
  direction: z.enum(['in', 'out']),
  type: z.string().min(1),
  boundary: z.enum(['internal', 'external']).optional(),
  audience: z.enum(['human', 'program', 'agent', 'message']).optional(),
  channel: z.string().optional(),
  protocol: z.string().optional(),
});

const ContractInput = z.object({
  name: z.string().min(1),
  input: z.string().optional(),
  output: z.string().optional(),
  behavior: z.string().optional(),
});

const server = new McpServer({ name: 'taraskit', version: '0.1.0' });

server.registerTool(
  'get_project',
  {
    title: 'Get project',
    description: 'Read the full TarasKit project contract (brief, app spec, blocks, tuning, design, config, tests, context).',
  },
  async () => {
    try {
      return ok(readRaw());
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'get_spec',
  {
    title: 'Get app spec',
    description: 'Read only the AppSpec (the app content + rules) from the project contract.',
  },
  async () => {
    try {
      return ok(readRaw().app);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'get_changes',
  {
    title: 'Get changes since aligned code',
    description:
      'Summarize which blueprint areas (app copy/fields, blocks, connections, design, tuning, config, tests) changed since the last time app code was aligned. Use this before /code or code edits to focus only on what changed.',
  },
  async () => {
    try {
      const project = readRaw();
      if (!existsSync(alignedContractFile)) {
        return ok({ ok: true, changed: true, lines: ['No previously aligned code — first scaffold.'], areas: ['all'] });
      }
      const aligned = JSON.parse(readFileSync(alignedContractFile, 'utf8'));
      return ok({ ok: true, ...summarizeContractChanges(aligned, project) });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'set_model',
  {
    title: 'Set app model',
    description:
      'Write the App Model (entities + relations, flows with steps, views, roles, jobs, integrations) attached to blocks: Store.entities, Logic.flows, UI.views, Auth.roles, Queue.jobs. Validated against AppModelSchema; enables auth/queue when roles/jobs exist.',
    inputSchema: { model: z.record(z.string(), z.unknown()) },
  },
  async ({ model }) => {
    const parsed = AppModelSchema.safeParse(model);
    if (!parsed.success) return fail('AppModel validation failed', parsed.error.issues);
    try {
      const project = readRaw();
      project.blocks.model = parsed.data;
      const enabled = { ...(project.blocks.enabled ?? {}) };
      if (parsed.data.roles.length && !enabled.auth) enabled.auth = { source: 'manual' };
      if (parsed.data.jobs.length && !enabled.queue) enabled.queue = { source: 'manual' };
      project.blocks.enabled = enabled;
      writeRaw(project);
      return ok({
        ok: true,
        entities: parsed.data.entities.map((entity) => entity.id),
        flows: parsed.data.flows.map((flow) => flow.id),
        views: parsed.data.views.map((view) => view.id),
        roles: parsed.data.roles.map((role) => role.id),
        jobs: parsed.data.jobs.map((job) => job.id),
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'set_tests',
  {
    title: 'Set tests',
    description:
      'Replace the project test cases (tests.cases) with project-specific tests derived from the brief and model. Each case: { id, label, target, kind, expectation, origin, enabled }. Use during brief setup and whenever behavior changes — no generic boilerplate tests.',
    inputSchema: {
      cases: z.array(z.record(z.string(), z.unknown())).max(64),
      runMode: z.enum(['demand', 'deploy', 'both']).optional(),
    },
  },
  async ({ cases, runMode }) => {
    const parsed: NonNullable<TarasKitProject['tests']['cases']> = [];
    const ids = new Set<string>();
    for (let index = 0; index < cases.length; index += 1) {
      const result = TestCaseSchema.safeParse(cases[index]);
      if (!result.success) return fail(`Test case ${index + 1} validation failed`, result.error.issues);
      if (ids.has(result.data.id)) return fail(`Test case id “${result.data.id}” is duplicated`);
      ids.add(result.data.id);
      parsed.push(result.data);
    }
    try {
      const project = readRaw();
      project.tests = {
        ...project.tests,
        cases: parsed,
        ...(runMode ? { runMode } : {}),
      };
      writeRaw(project);
      return ok({ ok: true, cases: parsed.length, ids: parsed.map((entry) => entry.id) });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'update_app',
  {
    title: 'Update app spec',
    description:
      'Replace the AppSpec (content + rules: title/copy, items, fields, storage, processing, io, output, theme, motif). Validated against AppSpecSchema.',
    inputSchema: { app: z.record(z.string(), z.unknown()) },
  },
  async ({ app }) => {
    const parsed = AppSpecSchema.safeParse(app);
    if (!parsed.success) return fail('AppSpec validation failed', parsed.error.issues);
    try {
      const project = readRaw();
      project.app = parsed.data;
      writeRaw(project);
      return ok({ ok: true, title: parsed.data.title });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'set_design_directions',
  {
    title: 'Set design directions',
    description:
      'Write the project design directions (2–6 distinct concepts, each with layout, palette, typography, radius, density and a project-specific prototype blueprint) and optionally select one. Replaces design.directions. Validated against DesignDirectionSchema.',
    inputSchema: {
      directions: z.array(z.record(z.string(), z.unknown())).min(1).max(6),
      designId: z.string().min(1).max(48).optional(),
    },
  },
  async ({ directions, designId }) => {
    const parsed: unknown[] = [];
    for (let index = 0; index < directions.length; index += 1) {
      const result = DesignDirectionSchema.safeParse(directions[index]);
      if (!result.success) return fail(`Design direction ${index + 1} validation failed`, result.error.issues);
      parsed.push(result.data);
    }
    try {
      const project = readRaw();
      const ids = new Set((parsed as { id: string }[]).map((direction) => direction.id));
      if (ids.size !== parsed.length) return fail('Design direction ids must be unique');
      project.design.directions = parsed as NonNullable<TarasKitProject['design']['directions']>;
      if (designId && ids.has(designId)) project.design.designId = designId;
      else if (!ids.has(project.design.designId)) project.design.designId = (parsed[0] as { id: string }).id;
      writeRaw(project);
      return ok({
        ok: true,
        designId: project.design.designId,
        directions: (parsed as { id: string; name: string; layout: string; accent: string; prototype?: { primaryKind?: string } }[]).map((direction) => ({
          id: direction.id,
          name: direction.name,
          layout: direction.layout,
          accent: direction.accent,
          prototype: direction.prototype?.primaryKind ?? null,
        })),
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'list_blocks',
  {
    title: 'List blocks',
    description: 'List the compiled blocks of the project: id, name, kind, role, lane, audience and ports.',
  },
  async () => {
    try {
      const program = compile(readRaw());
      return ok({
        blocks: program.blocks.map((block) => ({
          id: block.id,
          name: block.name,
          kind: block.kind,
          signature: block.signature,
          role: block.role,
          lane: block.lane ?? null,
          audience: block.audience ?? null,
          ports: block.ports,
          custom: Boolean(block.custom),
          ...(block.runtime ? { runtime: block.runtime } : {}),
          ...(block.hosting ? { hosting: block.hosting } : {}),
          ...(block.runtimeSource ? { runtimeSource: block.runtimeSource } : {}),
          ...(block.owns?.length ? { owns: block.owns } : {}),
          ...(block.rules?.length ? { rules: block.rules } : {}),
          ...(block.parent ? { parent: block.parent } : {}),
          ...(block.appliesTo?.length ? { appliesTo: block.appliesTo } : {}),
          ...(block.contracts?.length ? { contracts: block.contracts } : {}),
        })),
        connections: program.connections,
        constraints: program.constraints,
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'add_block',
  {
    title: 'Add custom block',
    description:
      'Create a developer-authored custom or system block (kind: interface | processor | store | modifier | dependency) with label, role, optional lane/audience/ports, runtime/hosting, owns/rules, parent (decomposition), appliesTo (modifier targets) and contracts. Written to blocks.custom.',
    inputSchema: {
      kind: z.enum(['interface', 'processor', 'store', 'modifier', 'dependency']),
      label: z.string().min(1),
      role: z.string().min(1),
      lane: z.enum(['interfaces', 'loop', 'modifiers']).optional(),
      audience: z.enum(['human', 'program', 'agent', 'message']).optional(),
      channel: z.string().optional(),
      ports: z.array(PortInput).optional(),
      runtime: z.string().optional(),
      hosting: z.string().optional(),
      runtimeSource: z.enum(['developer', 'recommended']).optional(),
      owns: z.array(z.string()).optional(),
      rules: z.array(z.string()).optional(),
      parent: z.string().optional(),
      appliesTo: z.array(z.string()).optional(),
      contracts: z.array(ContractInput).optional(),
    },
  },
  async (args) => {
    try {
      const project = readRaw();
      const custom = project.blocks.custom ?? [];
      const base = slugify(args.label);
      let id = base;
      let n = 2;
      while (project.blocks.custom?.some((block) => block.id === id) || ['ui', 'io', 'storage', 'processing', 'api', 'mcp', ...MODIFIER_KEYS].includes(id)) {
        id = `${base}-${n}`;
        n += 1;
      }
      const kind = args.kind;
      const audience = kind === 'interface' ? args.audience ?? 'program' : undefined;
      const ports = (args.ports ?? []).map((port) => portFor(kind, port as BlockPort, audience));
      const block: CustomBlock = {
        id,
        kind,
        label: args.label,
        role: args.role,
        ...(args.lane ? { lane: args.lane } : {}),
        ...(audience ? { audience } : {}),
        ...(kind === 'interface' ? { channel: args.channel ?? 'custom' } : {}),
        ports,
        ...(args.runtime ? { runtime: args.runtime } : {}),
        ...(args.hosting ? { hosting: args.hosting } : {}),
        ...(args.runtimeSource ? { runtimeSource: args.runtimeSource } : {}),
        ...(args.owns?.length ? { owns: args.owns } : {}),
        ...(args.rules?.length ? { rules: args.rules } : {}),
        ...(args.parent ? { parent: args.parent } : {}),
        ...(args.appliesTo?.length ? { appliesTo: args.appliesTo } : {}),
        ...(args.contracts?.length ? { contracts: args.contracts } : {}),
      };
      project.blocks.custom = [...custom, block];
      project.blocks.removed = (project.blocks.removed ?? []).filter((key) => key !== id);
      writeRaw(project);
      return ok({ ok: true, block });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'connect_blocks',
  {
    title: 'Connect blocks',
    description:
      'Add an explicit connection between two blocks or ports (from/to: "block" or "block.port"), with optional protocol (REST, SQL, import, event, MCP). Written to blocks.connections.',
    inputSchema: {
      from: z.string().min(1),
      to: z.string().min(1),
      protocol: z.string().optional(),
      note: z.string().optional(),
    },
  },
  async (args) => {
    try {
      const project = readRaw();
      const known = new Set<string>([
        'ui',
        'io',
        'storage',
        'processing',
        'api',
        'mcp',
        ...MODIFIER_KEYS,
        ...(project.blocks.custom ?? []).map((block) => block.id),
      ]);
      const fromRoot = args.from.split('.')[0] ?? args.from;
      const toRoot = args.to.split('.')[0] ?? args.to;
      if (!known.has(fromRoot)) return fail(`Unknown source block: ${fromRoot}`);
      if (!known.has(toRoot)) return fail(`Unknown target block: ${toRoot}`);
      if (fromRoot === toRoot) return fail('A block cannot connect to itself');
      const connections = [...(project.blocks.connections ?? [])];
      if (!connections.some((entry) => entry.from === args.from && entry.to === args.to)) {
        connections.push({
          from: args.from,
          to: args.to,
          ...(args.protocol ? { protocol: args.protocol } : {}),
          ...(args.note ? { note: args.note } : {}),
        });
      }
      project.blocks.connections = connections;
      writeRaw(project);
      return ok({ ok: true, connections });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'remove_connection',
  {
    title: 'Remove connection',
    description:
      'Remove explicit connections between blocks. Pass from and/or to ("block" or "block.port"; a bare block matches any port on that block), or all: true to clear every connection. Written to blocks.connections.',
    inputSchema: {
      from: z.string().min(1).optional(),
      to: z.string().min(1).optional(),
      all: z.boolean().optional(),
    },
  },
  async ({ from, to, all }) => {
    try {
      if (!all && !from && !to) return fail('Provide from, to, or all: true');
      const project = readRaw();
      const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;
      const matches = (endpoint: string, filter: string | undefined): boolean => {
        if (!filter) return true;
        return filter.includes('.') ? endpoint === filter : rootOf(endpoint) === filter;
      };
      const before = project.blocks.connections ?? [];
      const connections = all
        ? []
        : before.filter((entry) => !(matches(entry.from, from) && matches(entry.to, to)));
      const removed = before.length - connections.length;
      if (connections.length) project.blocks.connections = connections;
      else delete project.blocks.connections;
      writeRaw(project);
      return ok({ ok: true, removed, connections });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'remove_constraint',
  {
    title: 'Remove system constraint',
    description:
      'Remove a system-level constraint by exact text, or pass all: true to clear every constraint. Written to blocks.constraints.',
    inputSchema: {
      text: z.string().min(1).optional(),
      all: z.boolean().optional(),
    },
  },
  async ({ text, all }) => {
    try {
      if (!all && !text) return fail('Provide text or all: true');
      const project = readRaw();
      const before = project.blocks.constraints ?? [];
      const constraints = all
        ? []
        : before.filter((entry) => entry.trim() !== (text ?? '').trim());
      const removed = before.length - constraints.length;
      if (constraints.length) project.blocks.constraints = constraints;
      else delete project.blocks.constraints;
      writeRaw(project);
      return ok({ ok: true, removed, constraints });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'add_constraint',
  {
    title: 'Add system constraint',
    description: 'Add a system-level constraint (e.g. "Database access only through backend"). Written to blocks.constraints.',
    inputSchema: { text: z.string().min(1) },
  },
  async ({ text }) => {
    try {
      const project = readRaw();
      const constraints = [...(project.blocks.constraints ?? [])];
      if (!constraints.includes(text)) constraints.push(text);
      project.blocks.constraints = constraints;
      writeRaw(project);
      return ok({ ok: true, constraints });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'set_runtime',
  {
    title: 'Set block runtime',
    description:
      'Set the runtime and/or hosting for a block (developer override). Changing runtime updates strategy, config keys and makes generated code not aligned.',
    inputSchema: {
      id: z.string().min(1),
      runtime: z.string().optional(),
      hosting: z.string().optional(),
    },
  },
  async ({ id, runtime, hosting }) => {
    try {
      const project = readRaw();
      const custom = (project.blocks.custom ?? []).find((block) => block.id === id);
      if (custom) {
        project.blocks.custom = (project.blocks.custom ?? []).map((block) =>
          block.id === id
            ? {
                ...block,
                ...(runtime ? { runtime } : {}),
                ...(hosting ? { hosting } : {}),
                runtimeSource: 'developer' as const,
              }
            : block,
        );
      } else {
        project.blocks.overrides = {
          ...(project.blocks.overrides ?? {}),
          [id]: {
            ...project.blocks.overrides?.[id],
            ...(runtime ? { runtime } : {}),
            ...(hosting ? { hosting } : {}),
            runtimeSource: 'developer' as const,
          },
        };
      }
      writeRaw(project);
      return ok({ ok: true, id, runtime, hosting });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'update_block',
  {
    title: 'Update block',
    description:
      'Edit an existing block (built-in or custom): role/functionality, label, lane placement, or ports. Written to blocks.overrides.',
    inputSchema: {
      id: z.string().min(1),
      role: z.string().min(1).optional(),
      label: z.string().min(1).optional(),
      lane: z.enum(['interfaces', 'loop', 'modifiers']).optional(),
      ports: z.array(PortInput).optional(),
    },
  },
  async (args) => {
    try {
      const project = readRaw();
      const known = new Set<string>([
        'ui',
        'io',
        'storage',
        'processing',
        'api',
        'mcp',
        ...MODIFIER_KEYS,
        ...(project.blocks.custom ?? []).map((block) => block.id),
      ]);
      if (!known.has(args.id)) return fail(`Unknown block id: ${args.id}`);
      const { id, ...patch } = args;
      const nextPatch: Record<string, unknown> = { ...project.blocks.overrides?.[id], ...patch };
      if (Array.isArray(patch.ports)) {
        const custom = project.blocks.custom?.find((block) => block.id === id);
        const isInterface = custom?.kind === 'interface' || ['ui', 'io', 'api', 'mcp'].includes(id);
        nextPatch.ports = patch.ports.map((port) =>
          portFor(isInterface ? 'interface' : 'processor', port as BlockPort, custom?.audience),
        );
      }
      project.blocks.overrides = { ...(project.blocks.overrides ?? {}), [id]: nextPatch as never };
      writeRaw(project);
      return ok({ ok: true, id, override: project.blocks.overrides[id] });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'add_modifier',
  {
    title: 'Add modifier',
    description: 'Enable a modifier block: cache | queue | realtime | auth | search | ratelimit | telemetry.',
    inputSchema: { key: z.enum(MODIFIER_KEYS) },
  },
  async ({ key }) => {
    try {
      const project = readRaw();
      project.blocks.enabled = { ...(project.blocks.enabled ?? {}), [key]: { source: 'manual' } };
      project.blocks.removed = (project.blocks.removed ?? []).filter((id) => id !== key);
      writeRaw(project);
      return ok({ ok: true, enabled: key });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'remove_block',
  {
    title: 'Remove block',
    description: 'Remove a block from the graph: deletes a custom block, disables an optional block, or removes a core block.',
    inputSchema: { id: z.string().min(1) },
  },
  async ({ id }) => {
    try {
      const project = readRaw();
      const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;
      if (project.blocks.connections?.length) {
        project.blocks.connections = project.blocks.connections.filter(
          (entry) => rootOf(entry.from) !== id && rootOf(entry.to) !== id,
        );
      }
      const custom = (project.blocks.custom ?? []).find((block) => block.id === id);
      if (custom) {
        project.blocks.custom = (project.blocks.custom ?? []).filter(
          (block) => block.id !== id && block.parent !== id,
        );
        if (project.blocks.overrides) delete project.blocks.overrides[id];
      } else if (project.blocks.enabled && id in project.blocks.enabled) {
        const next = { ...project.blocks.enabled };
        delete next[id as keyof typeof next];
        project.blocks.enabled = next;
      } else {
        const removed = new Set(project.blocks.removed ?? []);
        removed.add(id);
        project.blocks.removed = [...removed];
      }
      writeRaw(project);
      return ok({ ok: true, removed: id });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'validate',
  {
    title: 'Validate contract',
    description: 'Validate the project contract against taraskit-schema. Returns ok or the list of issues.',
  },
  async () => {
    try {
      const parsed = checkProject(readRaw());
      if (!parsed.success) return ok({ ok: false, issues: parsed.error.issues });
      const program = compile(parsed.data);
      const systemIssues = validateSystem(program, parsed.data.config);
      if (systemIssues.length) return ok({ ok: false, schemaVersion: parsed.data.schemaVersion, issues: systemIssues });
      return ok({ ok: true, schemaVersion: parsed.data.schemaVersion });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'compile',
  {
    title: 'Compile program',
    description: 'Run the deterministic compiler on the current contract: returns blocks, taraskit.tsr code and target.',
    inputSchema: { includeCode: z.boolean().optional() },
  },
  async ({ includeCode }) => {
    try {
      const project = readRaw();
      const parsed = checkProject(project);
      if (!parsed.success) return fail('Contract is invalid — run validate', parsed.error.issues);
      const program = compile(parsed.data);
      return ok({
        ok: true,
        target: program.target,
        revision: program.revision,
        blocks: program.blocks.map((block) => ({
          id: block.id,
          name: block.name,
          kind: block.kind,
          signature: block.signature,
          ...(block.runtime ? { runtime: block.runtime } : {}),
          ...(block.hosting ? { hosting: block.hosting } : {}),
          ...(block.parent ? { parent: block.parent } : {}),
        })),
        connections: program.connections,
        constraints: program.constraints,
        ...(includeCode === false ? {} : { code: program.code }),
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'run_tests',
  {
    title: 'Run tests',
    description: 'Run the deterministic test suite against the current contract and return per-test results.',
  },
  async () => {
    try {
      const project = readRaw();
      const parsed = checkProject(project);
      if (!parsed.success) return fail('Contract is invalid — run validate', parsed.error.issues);
      const program = compile(parsed.data);
      const cases = parsed.data.tests?.cases ?? [];
      const enabledCases = cases.filter((entry) => entry.enabled);
      const enabledIds = new Set(enabledCases.map((entry) => entry.id));
      const caseIdFor = (testId: string) =>
        testId.startsWith('model-')
          ? testId
          : testId === 'capacity' || testId === 'reference'
            ? 'case-capacity'
            : `case-${testId}`;
      const autoTests = buildTests(parsed.data.app, program).filter((test) => enabledIds.has(caseIdFor(test.id)));
      const autoIds = new Set(autoTests.map((test) => test.id));
      const presentBlocks = new Set(program.blocks.map((block) => block.id));
      const results = autoTests.map((test) => {
        try {
          test.run();
          return { id: test.id, label: test.label, status: 'pass' as const, detail: 'ok' };
        } catch (error) {
          return { id: test.id, label: test.label, status: 'fail' as const, detail: error instanceof Error ? error.message : String(error) };
        }
      });
      for (const entry of enabledCases) {
        const mappedAuto = entry.id.startsWith('model-')
          ? autoIds.has(entry.id)
          : entry.id === 'case-capacity'
            ? autoIds.has('capacity') || autoIds.has('reference')
            : autoIds.has(entry.id.replace(/^case-/, ''));
        if (mappedAuto) continue;
        try {
          if (!entry.expectation.trim()) throw new Error('This test has no expectation written yet.');
          if (entry.target !== 'program' && !presentBlocks.has(entry.target)) {
            throw new Error(`Target block ${entry.target} is missing from the program.`);
          }
          results.push({ id: entry.id, label: entry.label, status: 'pass' as const, detail: 'ok' });
        } catch (error) {
          results.push({
            id: entry.id,
            label: entry.label,
            status: 'fail' as const,
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }
      const failed = results.filter((result) => result.status === 'fail').length;
      const payload = {
        ranAt: Date.now(),
        passed: results.length - failed,
        failed,
        results,
      };
      try {
        mkdirSync(dirname(testsFile), { recursive: true });
        writeFileSync(testsFile, `${JSON.stringify(payload, null, 2)}\n`);
      } catch {
        // test results sync is best-effort
      }
      return ok({ ok: failed === 0, passed: payload.passed, failed, results });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'commit_snapshot',
  {
    title: 'Commit snapshot',
    description: 'Record a commit for the current project contract (appends to the workspace history log).',
    inputSchema: { message: z.string().min(1) },
  },
  async ({ message }) => {
    try {
      const project = readRaw();
      const id = randomUUID().slice(0, 7);
      const entry = {
        id,
        message,
        time: Date.now(),
        author: 'Agent',
        changes: ['snapshot saved'],
        title: project.app?.title ?? 'Untitled',
        branch: 'main',
        parent: null,
        contract: project,
      };
      mkdirSync(dirname(historyFile), { recursive: true });
      appendFileSync(historyFile, `${JSON.stringify(entry)}\n`);
      return ok({ ok: true, commit: { id: entry.id, message: entry.message, time: entry.time, title: entry.title } });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
