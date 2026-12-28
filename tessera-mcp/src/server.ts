import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AppSpecSchema,
  TesseraProjectSchema,
  type BlockPort,
  type CustomBlock,
  type TesseraProject,
} from '../../packages/tessera-schema/src/index.ts';
import { compileProgram } from '../../src/lib/compile.ts';
import { buildTests } from '../../src/lib/tests.ts';

/**
 * Tessera MCP server (Phase 1).
 *
 * Gives OpenCode agents first-class Tessera tools instead of blind file edits:
 * the project contract is a JSON file in the workspace (`TESSERA_PROJECT_FILE`
 * or `./.tessera/project.json`). Every mutation is validated; compile + tests
 * run the real deterministic engine from `src/lib/`.
 */

const projectFile =
  process.env.TESSERA_PROJECT_FILE && process.env.TESSERA_PROJECT_FILE.trim()
    ? resolve(process.env.TESSERA_PROJECT_FILE)
    : resolve(process.cwd(), '.tessera', 'project.json');
const historyFile = join(dirname(projectFile), 'history.jsonl');

const MODIFIER_KEYS = ['cache', 'queue', 'realtime', 'auth', 'search', 'ratelimit', 'telemetry'] as const;
const OPTIONAL_KEYS = ['api', 'mcp', ...MODIFIER_KEYS] as const;

function readRaw(): TesseraProject {
  if (!existsSync(projectFile)) {
    throw new Error(`No project contract at ${projectFile} (set TESSERA_PROJECT_FILE or write .tessera/project.json)`);
  }
  return JSON.parse(readFileSync(projectFile, 'utf8')) as TesseraProject;
}

function writeRaw(project: TesseraProject) {
  mkdirSync(dirname(projectFile), { recursive: true });
  writeFileSync(projectFile, `${JSON.stringify(project, null, 2)}\n`);
}

function checkProject(project: unknown) {
  return TesseraProjectSchema.safeParse(project);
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

function compile(project: TesseraProject) {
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
});

const server = new McpServer({ name: 'tessera', version: '0.1.0' });

server.registerTool(
  'get_project',
  {
    title: 'Get project',
    description: 'Read the full Tessera project contract (brief, app spec, blocks, tuning, design, config, tests, context).',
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
  'list_blocks',
  {
    title: 'List blocks',
    description: 'List the compiled blocks of the project: id, name, kind, role, lane, audience and ports.',
  },
  async () => {
    try {
      const program = compile(readRaw());
      return ok(
        program.blocks.map((block) => ({
          id: block.id,
          name: block.name,
          kind: block.kind,
          signature: block.signature,
          role: block.role,
          lane: block.lane ?? null,
          audience: block.audience ?? null,
          ports: block.ports,
          custom: Boolean(block.custom),
        })),
      );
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
      'Create a developer-authored custom block (kind: interface | processor | store | modifier) with label, role/functionality, optional lane, audience and ports. Written to blocks.custom.',
    inputSchema: {
      kind: z.enum(['interface', 'processor', 'store', 'modifier']),
      label: z.string().min(1),
      role: z.string().min(1),
      lane: z.enum(['interfaces', 'loop', 'modifiers']).optional(),
      audience: z.enum(['human', 'program', 'agent', 'message']).optional(),
      channel: z.string().optional(),
      ports: z.array(PortInput).optional(),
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
      const custom = (project.blocks.custom ?? []).find((block) => block.id === id);
      if (custom) {
        project.blocks.custom = (project.blocks.custom ?? []).filter((block) => block.id !== id);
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
    description: 'Validate the project contract against tessera-schema. Returns ok or the list of issues.',
  },
  async () => {
    try {
      const parsed = checkProject(readRaw());
      if (parsed.success) return ok({ ok: true, schemaVersion: parsed.data.schemaVersion });
      return ok({ ok: false, issues: parsed.error.issues });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

server.registerTool(
  'compile',
  {
    title: 'Compile program',
    description: 'Run the deterministic compiler on the current contract: returns blocks, tessera.tsr code and target.',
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
        blocks: program.blocks.map((block) => ({ id: block.id, name: block.name, kind: block.kind, signature: block.signature })),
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
      const tests = buildTests(parsed.data.app, program);
      const results = tests.map((test) => {
        try {
          test.run();
          return { id: test.id, label: test.label, status: 'pass' as const, detail: 'ok' };
        } catch (error) {
          return { id: test.id, label: test.label, status: 'fail' as const, detail: error instanceof Error ? error.message : String(error) };
        }
      });
      const failed = results.filter((result) => result.status === 'fail').length;
      return ok({ ok: failed === 0, passed: results.length - failed, failed, results });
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
      const entry = { id, message, time: Date.now(), title: project.app?.title ?? 'Untitled' };
      mkdirSync(dirname(historyFile), { recursive: true });
      appendFileSync(historyFile, `${JSON.stringify(entry)}\n`);
      return ok({ ok: true, commit: entry });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
