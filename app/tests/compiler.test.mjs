// Deterministic compiler engine tests: closure, system validation, App Model runtime.
// Covers contract cases t-closure, t-system-graph and t-model-runtime.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerTsHooks } from './ts-hooks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
registerTsHooks();
const ts = (rel) => pathToFileURL(join(appRoot, rel)).href;

const { computeClosure, computeProgramKeys } = await import(ts('src/lib/closure.ts'));
const { validateSystem } = await import(ts('src/lib/system.ts'));
const {
  createModelState,
  runFlow,
  runJob,
  viewsForRole,
  canRoleRunFlow,
} = await import(ts('src/lib/modelRuntime.ts'));

function spec(overrides = {}) {
  return {
    title: 'Test app',
    kicker: '',
    headline: '',
    description: '',
    ctaLabel: '',
    formTitle: '',
    submitLabel: '',
    successTitle: '',
    successBody: '',
    itemsLabel: '',
    items: [],
    fields: [],
    storage: { collection: 'records', label: 'Records', unit: 'records', seedCount: 0 },
    processing: {
      verb: 'create',
      summary: '',
      rules: [],
      priceFromItem: false,
      capacityFromItem: false,
      referencePrefix: 'TK',
    },
    io: { inbound: '', outbound: '', outboundDetail: '' },
    output: { kind: 'confirmation', label: 'Result' },
    theme: 'ink',
    motif: 'grid',
    tags: [],
    ...overrides,
  };
}

test('t-closure: Closure derives blocks per active audience', () => {
  const formSpec = spec({ fields: [{ id: 'name', label: 'Name', type: 'text', required: true }] });
  const human = computeClosure(formSpec, {});
  assert.ok(human.includes('ui'));
  assert.ok(human.includes('processing'));
  assert.ok(human.includes('storage'));
  assert.ok(!human.includes('api') && !human.includes('mcp') && !human.includes('io'));

  // Program-only app: no fields/items, no message outbound, API enabled → no UI block.
  const programOnly = computeClosure(spec(), { api: { source: 'manual' } });
  assert.deepEqual(programOnly, ['api', 'processing', 'storage']);
  assert.ok(!programOnly.includes('ui'));

  // Agent audience via MCP toggle.
  const agent = computeClosure(spec(), { mcp: { source: 'manual' } });
  assert.ok(agent.includes('mcp'));
  assert.ok(!agent.includes('ui'));

  // Message audience when an outbound channel exists.
  const messaging = computeClosure(
    spec({ fields: [{ id: 'email', label: 'Email', type: 'email', required: true }], io: { inbound: 'form', outbound: 'Email receipt', outboundDetail: '' } }),
    {},
  );
  assert.ok(messaging.includes('ui'));
  assert.ok(messaging.includes('io'));

  // Removed core ids are excluded; active modifiers are appended.
  const keys = computeProgramKeys(formSpec, { cache: { source: 'manual' } }, ['processing']);
  assert.ok(!keys.includes('processing'));
  assert.ok(keys.includes('cache'));
  assert.ok(keys.includes('ui') && keys.includes('storage'));
});

test('t-system-graph: System validation rejects bad connections and store violations', () => {
  const blocks = [
    { id: 'frontend', kind: 'interface', name: 'Frontend', custom: true, runtime: 'React', hosting: 'Cloudflare Pages' },
    { id: 'backend', kind: 'processor', name: 'Backend', custom: true, runtime: 'Node.js', hosting: 'Cloudflare Workers' },
    { id: 'database', kind: 'store', name: 'Database', custom: true, runtime: 'SQLite', hosting: 'Cloudflare D1' },
  ];

  const unknown = validateSystem({
    blocks,
    connections: [{ from: 'ghost', to: 'backend' }, { from: 'backend', to: 'nowhere' }],
    constraints: [],
  });
  assert.ok(unknown.some((line) => line.includes('unknown source block “ghost”')));
  assert.ok(unknown.some((line) => line.includes('unknown target block “nowhere”')));

  const selfLink = validateSystem({
    blocks,
    connections: [{ from: 'backend', to: 'backend' }],
    constraints: [],
  });
  assert.ok(selfLink.some((line) => line.includes('cannot connect to itself')));

  const duplicate = validateSystem({
    blocks,
    connections: [
      { from: 'backend', to: 'database' },
      { from: 'backend', to: 'database' },
    ],
    constraints: [],
  });
  assert.ok(duplicate.some((line) => line.includes('duplicate connection')));

  // Constraint: database only reachable through the backend.
  const constraint = 'Database access only through backend';
  const violation = validateSystem({
    blocks,
    connections: [
      { from: 'backend', to: 'database' },
      { from: 'frontend', to: 'database' },
    ],
    constraints: [constraint],
  });
  assert.ok(violation.some((line) => line.includes('violated') && line.includes('frontend')));
  const allowed = validateSystem({
    blocks,
    connections: [{ from: 'backend', to: 'database' }],
    constraints: [constraint],
  });
  assert.deepEqual(allowed, []);

  // System blocks are the source of truth: D1 store + DATABASE_URL or a postgres target contradicts.
  const staleConfig = validateSystem(
    { blocks, connections: [{ from: 'backend', to: 'database' }], constraints: [], target: 'workers · postgres' },
    [{ key: 'DATABASE_URL' }],
  );
  assert.ok(staleConfig.some((line) => line.includes('DATABASE_URL') && line.includes('D1_DATABASE_ID')));
  assert.ok(staleConfig.some((line) => line.includes('contradicts store block database')));
});

test('t-model-runtime: App Model preview runs flows, roles, jobs and tenant isolation', () => {
  const model = {
    entities: [
      {
        id: 'task',
        name: 'Task',
        tenantScoped: true,
        fields: [
          { id: 'title', label: 'Title', type: 'text', required: true },
          { id: 'status', label: 'Status', type: 'enum', options: ['open', 'done'] },
        ],
      },
      { id: 'note', name: 'Note', fields: [{ id: 'body', label: 'Body', type: 'text' }] },
    ],
    flows: [
      {
        id: 'create_task',
        label: 'Create task',
        input: [{ id: 'title', label: 'Title', type: 'text', required: true }],
        steps: [
          { op: 'validate', fields: ['title'] },
          { op: 'compute', field: 'label', value: 'input.title' },
          { op: 'create', entity: 'task' },
        ],
        output: { entity: 'task', message: 'Task created' },
      },
      {
        id: 'list_tasks',
        label: 'List tasks',
        steps: [{ op: 'read', entity: 'task' }],
      },
      {
        id: 'close_task',
        label: 'Close task',
        steps: [
          { op: 'read', entity: 'task' },
          { op: 'update', entity: 'task', field: 'status', value: 'done' },
        ],
      },
    ],
    views: [
      { id: 'task_board', label: 'Tasks', kind: 'list', entity: 'task', roles: ['member'], actions: ['create_task'] },
      { id: 'home', label: 'Home', kind: 'dashboard', entity: 'note' },
    ],
    roles: [
      { id: 'member', name: 'Member', views: ['task_board'], actions: ['create_task', 'list_tasks', 'close_task'] },
      { id: 'guest', name: 'Guest', views: ['home'], actions: ['list_tasks'] },
    ],
    jobs: [{ id: 'nightly', label: 'Nightly', trigger: 'schedule', schedule: '0 3 * * *', flow: 'list_tasks' }],
    integrations: [],
  };

  const state = createModelState(model, { tenantId: 'acme' });

  // Required-field validation runs before any step.
  const missing = runFlow(state, 'create_task', {});
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.title);

  // Steps execute in order; created record is tenant-scoped.
  const created = runFlow(state, 'create_task', { title: 'Ship it' });
  assert.equal(created.ok, true);
  assert.deepEqual(created.events.map((event) => event.kind), ['validate', 'compute', 'create']);
  assert.equal(created.record.title, 'Ship it');
  assert.equal(created.record.tenantId, 'acme');

  // Tenant isolation: another tenant cannot read acme's task.
  const otherTenant = runFlow(state, 'list_tasks', {}, { tenantId: 'globex' });
  assert.equal(otherTenant.ok, true);
  assert.equal(otherTenant.records.length, 0);
  const sameTenant = runFlow(state, 'list_tasks', {}, { tenantId: 'acme' });
  assert.equal(sameTenant.records.length, 1);
  assert.equal(sameTenant.records[0].title, 'Ship it');

  // Role gates: guest is denied, member is allowed.
  assert.equal(canRoleRunFlow(model, 'guest', 'create_task'), false);
  assert.equal(canRoleRunFlow(model, 'member', 'create_task'), true);
  const denied = runFlow(state, 'create_task', { title: 'Blocked' }, { roleId: 'guest' });
  assert.equal(denied.ok, false);
  assert.match(denied.message, /cannot run create_task/);
  const allowed = runFlow(state, 'create_task', { title: 'Allowed' }, { roleId: 'member' });
  assert.equal(allowed.ok, true);

  // Views are filtered by role (views without roles are visible to everyone).
  assert.deepEqual(viewsForRole(model, 'member').map((view) => view.id), ['task_board', 'home']);
  assert.deepEqual(viewsForRole(model, 'guest').map((view) => view.id), ['home']);

  // Jobs trigger their flow.
  const job = runJob(state, 'nightly');
  assert.equal(job.ok, true);
  assert.equal(job.flowId, 'list_tasks');
});
