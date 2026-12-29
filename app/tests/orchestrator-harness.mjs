// Test harness: boots the real local orchestrator (scripted mode, no OpenCode)
// in a throwaway workspace root so integration tests exercise real HTTP endpoints.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export async function startOrchestrator(options = {}) {
  const root = options.root ?? mkdtempSync(join(tmpdir(), 'taraskit-orch-'));
  const workspaceRoot = join(root, 'projects');
  mkdirSync(workspaceRoot, { recursive: true });
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', join(appRoot, 'orchestrator', 'src', 'index.ts')],
    {
      cwd: appRoot,
      env: {
        ...process.env,
        TARASKIT_OPENCODE: 'off',
        TARASKIT_ORCHESTRATOR_PORT: String(port),
        TARASKIT_WORKSPACE_ROOT: workspaceRoot,
        TARASKIT_WORKSPACE_REGISTRY: join(root, 'workspaces.json'),
        TARASKIT_WATCH_MS: '150',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  let healthy = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Orchestrator exited early (${child.exitCode}):\n${logs}`);
    }
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) {
        healthy = true;
        break;
      }
    } catch {
      // keep waiting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!healthy) {
    try {
      child.kill('SIGKILL');
    } catch {
      // ignore
    }
    throw new Error(`Orchestrator did not start on ${base}:\n${logs}`);
  }

  return {
    base,
    port,
    root,
    workspaceRoot,
    child,
    logs: () => logs,
    async api(path, init = {}) {
      const response = await fetch(`${base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      });
      const text = await response.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: response.status, data };
    },
    async stop() {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            try {
              if (child.exitCode === null) child.kill('SIGKILL');
            } catch {
              // ignore
            }
            resolve();
          }, 3000);
          child.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      if (!options.keep) {
        try {
          rmSync(root, { recursive: true, force: true });
        } catch {
          // best effort
        }
      }
    },
  };
}

export async function waitFor(check, { timeout = 15000, interval = 150, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await check();
    if (last) return last;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** Small deterministic multi-part system contract used for codegen + runner tests. */
export function sampleSystemContract(name = 'Task Tracker') {
  return {
    schemaVersion: '0.2.0',
    brief: { name, idea: 'Track team tasks', problem: 'Work gets lost', audience: 'Teams', directionCount: 1 },
    app: {
      title: name,
      kicker: 'Team tasks',
      headline: 'Keep work visible',
      description: 'A small tenant-scoped task tracker.',
      ctaLabel: 'Add task',
      formTitle: 'New task',
      submitLabel: 'Create task',
      successTitle: 'Task created',
      successBody: 'Thanks — saved.',
      itemsLabel: 'Tasks',
      items: [],
      fields: [{ id: 'title', label: 'Title', type: 'text', required: true }],
      storage: { collection: 'tasks', label: 'Tasks', unit: 'tasks', seedCount: 0 },
      processing: {
        verb: 'create',
        summary: 'Creates tenant-scoped tasks.',
        rules: ['Every row is tenant-scoped'],
        priceFromItem: false,
        capacityFromItem: false,
        referencePrefix: 'TT',
      },
      io: { inbound: 'form', outbound: '', outboundDetail: '' },
      output: { kind: 'confirmation', label: 'Task' },
      theme: 'ink',
      motif: 'grid',
      tags: ['tasks'],
    },
    blocks: {
      custom: [
        {
          id: 'frontend',
          kind: 'interface',
          label: 'Frontend',
          role: 'Task board UI',
          lane: 'interfaces',
          audience: 'human',
          channel: 'ui',
          runtime: 'React',
          hosting: 'Cloudflare Pages',
          runtimeSource: 'developer',
          owns: ['UI'],
          rules: [],
          ports: [],
        },
        {
          id: 'backend',
          kind: 'processor',
          label: 'Backend',
          role: 'Task API + tenant isolation',
          lane: 'loop',
          runtime: 'Node.js',
          hosting: 'Cloudflare Workers',
          runtimeSource: 'developer',
          owns: ['business logic', 'tenant isolation', 'database access'],
          rules: ['Database access only through backend'],
          ports: [],
        },
        {
          id: 'database',
          kind: 'store',
          label: 'Database',
          role: 'D1 storage',
          runtime: 'SQLite',
          hosting: 'Cloudflare D1',
          runtimeSource: 'developer',
          owns: ['tenant data'],
          rules: ['Only reachable from the backend'],
          ports: [],
        },
        {
          id: 'shared',
          kind: 'dependency',
          label: 'Shared package',
          role: 'Shared model',
          runtime: 'TypeScript',
          hosting: 'npm library',
          runtimeSource: 'developer',
          owns: ['shared types'],
          rules: [],
          ports: [],
        },
      ],
      overrides: {},
      enabled: {},
      removed: ['ui', 'io', 'processing', 'storage'],
      connections: [
        { from: 'frontend', to: 'backend', protocol: 'REST' },
        { from: 'backend', to: 'database', protocol: 'SQL' },
        { from: 'frontend', to: 'shared', protocol: 'import' },
        { from: 'backend', to: 'shared', protocol: 'import' },
      ],
      constraints: ['Database access only through backend'],
      model: {
        entities: [
          {
            id: 'task',
            name: 'Task',
            tenantScoped: true,
            fields: [
              { id: 'title', label: 'Title', type: 'text', required: true },
              { id: 'done', label: 'Done', type: 'boolean' },
            ],
          },
        ],
        flows: [
          {
            id: 'create_task',
            label: 'Create task',
            input: [{ id: 'title', label: 'Title', type: 'text', required: true }],
            steps: [
              { op: 'validate', fields: ['title'] },
              { op: 'create', entity: 'task' },
            ],
            output: { entity: 'task', message: 'Task created' },
          },
          {
            id: 'list_tasks',
            label: 'List tasks',
            steps: [{ op: 'read', entity: 'task' }],
          },
        ],
        views: [
          { id: 'tasks', label: 'Tasks', kind: 'list', entity: 'task', roles: ['member'], actions: ['create_task', 'list_tasks'] },
        ],
        roles: [
          { id: 'member', name: 'Member', views: ['tasks'], actions: ['create_task', 'list_tasks'] },
          { id: 'viewer', name: 'Viewer', views: ['tasks'], actions: ['list_tasks'] },
        ],
        jobs: [{ id: 'nightly', label: 'Nightly', trigger: 'schedule', schedule: '0 3 * * *', flow: 'list_tasks' }],
        integrations: [],
      },
    },
    tuning: { performance: 50, speed: 50, reliability: 50, concurrency: 50, cost: 50, security: 50, observability: 50, consistency: 50 },
    design: {
      designId: 'studio-3001',
      hints: { accent: null, background: null, text: null, surface: null, inspiration: [] },
      directions: [
        {
          id: 'studio-3001',
          name: 'Studio 3001 Ink Shell',
          essence: 'Dark ink shell with orange accent',
          layout: 'split',
          radius: 'soft',
          display: 'sans',
          density: 'compact',
          bg: '#0b1211',
          card: '#15201e',
          ink: '#f3efe5',
          accent: '#ff6b3d',
          soft: '#1a2724',
          muted: '#7d948d',
          danger: '#d64b3c',
          dark: true,
        },
      ],
      references: [],
    },
    config: [],
    tests: { cases: [], runMode: 'demand' },
    context: { attachments: [], links: [] },
  };
}
