/* Mock project data for the Studio 3001 prototype.
   No network, no backend — everything the studio shows comes from here. */
(function () {
  const T = (window.T3001 = window.T3001 || {});

  T.sliderDefs = [
    { key: 'performance', label: 'Performance', group: 'core' },
    { key: 'speed', label: 'Speed', group: 'core' },
    { key: 'reliability', label: 'Reliability', group: 'core' },
    { key: 'concurrency', label: 'Concurrency', group: 'core' },
    { key: 'cost', label: 'Cost efficiency', group: 'guardrail' },
    { key: 'security', label: 'Security', group: 'guardrail' },
    { key: 'observability', label: 'Observability', group: 'guardrail' },
    { key: 'consistency', label: 'Consistency', group: 'guardrail' },
  ];

  T.defaultSliders = {
    performance: 58,
    speed: 62,
    reliability: 64,
    concurrency: 48,
    cost: 55,
    security: 52,
    observability: 44,
    consistency: 60,
  };

  T.sliderLevel = function (v) {
    if (v <= 25) return 'Low';
    if (v <= 45) return 'Light';
    if (v <= 65) return 'Balanced';
    if (v <= 82) return 'High';
    return 'Max';
  };

  /* Catalog of blocks that can be added to any project. */
  T.catalog = [
    {
      key: 'ui', group: 'interface', kind: 'UI', tone: 'ui', audience: 'human', label: 'UI',
      name: 'Console', desc: 'A screen people use to read and act on the app.',
      ports: [{ dir: 'in', name: 'view', note: 'render' }, { dir: 'out', name: 'action', note: 'user intent' }],
      tags: ['responsive'],
    },
    {
      key: 'api', group: 'interface', kind: 'API', tone: 'io', audience: 'program', label: 'API',
      name: 'HTTP API', desc: 'Endpoints programs call over HTTP.',
      ports: [{ dir: 'in', name: 'request', note: 'JSON' }, { dir: 'out', name: 'response', note: 'status + body' }],
      tags: ['REST'],
    },
    {
      key: 'mcp', group: 'interface', kind: 'MCP', tone: 'io', audience: 'agent', label: 'MCP',
      name: 'MCP server', desc: 'Tools an AI agent can call directly.',
      ports: [{ dir: 'in', name: 'tool call' }, { dir: 'out', name: 'tool result' }],
      tags: ['tools'],
    },
    {
      key: 'msg', group: 'interface', kind: 'Messages', tone: 'io', audience: 'message', label: 'Messages',
      name: 'Outbound messages', desc: 'Emails, webhooks or chat notifications.',
      ports: [{ dir: 'in', name: 'send' }, { dir: 'out', name: 'delivered' }],
      tags: ['templates'],
    },
    {
      key: 'logic', group: 'core', kind: 'Logic', tone: 'logic', audience: 'core', label: 'Logic',
      name: 'Request handler', desc: 'The decisions and flows that make the app work.',
      ports: [{ dir: 'in', name: 'input' }, { dir: 'out', name: 'result' }],
      tags: ['flows'],
    },
    {
      key: 'store', group: 'core', kind: 'Store', tone: 'store', audience: 'core', label: 'Store',
      name: 'Data store', desc: 'Persistent tables the app reads and writes.',
      ports: [{ dir: 'in', name: 'write' }, { dir: 'out', name: 'read' }],
      tags: ['D1'],
    },
    {
      key: 'cache', group: 'modifier', kind: 'Cache', tone: 'modifier', audience: 'auto', label: 'Cache',
      name: 'Response cache', desc: 'Keeps hot reads close to the request.',
      ports: [{ dir: 'in', name: 'get' }, { dir: 'out', name: 'hit / miss' }],
      tags: ['auto'],
    },
    {
      key: 'queue', group: 'modifier', kind: 'Queue', tone: 'modifier', audience: 'auto', label: 'Queue',
      name: 'Job queue', desc: 'Buffers work and retries it later.',
      ports: [{ dir: 'in', name: 'enqueue' }, { dir: 'out', name: 'consume' }],
      tags: ['auto'],
    },
    {
      key: 'realtime', group: 'modifier', kind: 'Realtime', tone: 'modifier', audience: 'auto', label: 'Realtime',
      name: 'Live channel', desc: 'Pushes updates to connected clients.',
      ports: [{ dir: 'in', name: 'publish' }, { dir: 'out', name: 'stream' }],
      tags: ['auto'],
    },
    {
      key: 'auth', group: 'modifier', kind: 'Auth', tone: 'modifier', audience: 'auto', label: 'Auth',
      name: 'Sign-in + sessions', desc: 'Identifies users and protects routes.',
      ports: [{ dir: 'in', name: 'session' }, { dir: 'out', name: 'user' }],
      tags: ['auto'],
    },
    {
      key: 'search', group: 'modifier', kind: 'Search', tone: 'modifier', audience: 'auto', label: 'Search',
      name: 'Search index', desc: 'Full-text lookups across records.',
      ports: [{ dir: 'in', name: 'query' }, { dir: 'out', name: 'matches' }],
      tags: ['auto'],
    },
    {
      key: 'ratelimit', group: 'modifier', kind: 'Rate limit', tone: 'modifier', audience: 'auto', label: 'Rate limit',
      name: 'Rate limiter', desc: 'Caps requests per key in a time window.',
      ports: [{ dir: 'in', name: 'request' }, { dir: 'out', name: 'allow / 429' }],
      tags: ['auto'],
    },
    {
      key: 'telemetry', group: 'modifier', kind: 'Telemetry', tone: 'modifier', audience: 'auto', label: 'Telemetry',
      name: 'Traces + logs', desc: 'Emits structured events you can act on.',
      ports: [{ dir: 'in', name: 'event' }, { dir: 'out', name: 'trace' }],
      tags: ['auto'],
    },
  ];

  const catalogByKey = Object.fromEntries(T.catalog.map((item) => [item.key, item]));
  T.catalogByKey = catalogByKey;

  T.blockFromCatalog = function (key) {
    const item = catalogByKey[key];
    if (!item) return null;
    return {
      id: key,
      group: item.group,
      kind: item.kind,
      tone: item.tone,
      audience: item.audience,
      name: item.name,
      desc: item.desc,
      ports: item.ports,
      tags: item.tags,
      code: null,
    };
  };

  const split = (text) => text.replace(/^\n/, '').split('\n');
  const span = (lines, startText, endText) => {
    const start = lines.findIndex((line) => line.includes(startText));
    let end = lines.findIndex((line) => line.includes(endText));
    if (start < 0) return { start: 1, end: 1 };
    if (end < 0 || end < start) end = start;
    return { start: start + 1, end: end + 1 };
  };

  /* ------------------------------------------------------------------ */
  /* Hookline — primary project (a webhook delivery tool)                */
  /* ------------------------------------------------------------------ */

  const hookWorker = split(`
// Hookline worker — ingest, verify, enqueue, deliver.
import { Hmac } from './lib/hmac.js';

// --- Signing secrets -------------------------------------------------
const SECRETS = new Map();

export async function loadSecrets(env) {
  const rows = await env.DB.prepare('SELECT source, secret FROM endpoints').all();
  SECRETS.clear();
  for (const row of rows.results) SECRETS.set(row.source, row.secret);
}

export function verify(source, body, signature) {
  const secret = SECRETS.get(source);
  if (!secret) return false;
  return Hmac.sha256(secret, body) === signature;
}

// --- Ingest endpoint -------------------------------------------------
export async function handleIngest(request, env) {
  const url = new URL(request.url);
  const source = url.pathname.split('/').pop();
  const raw = await request.text();
  const signature = request.headers.get('x-hookline-signature') || '';
  if (!verify(source, raw, signature)) {
    return new Response('invalid signature', { status: 401 });
  }
  const event = JSON.parse(raw);
  const duplicate = await env.DB.prepare(
    'SELECT id FROM deliveries WHERE event_id = ?'
  ).bind(event.id).first();
  if (duplicate) {
    return Response.json({ id: duplicate.id, duplicate: true }, { status: 202 });
  }
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO deliveries (id, source, event_id, payload, status) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, source, event.id, raw, 'queued').run();
  await env.QUEUE.send({ deliveryId: id, source });
  return Response.json({ id, queued: true }, { status: 202 });
}

// --- Delivery worker -------------------------------------------------
const BACKOFF = [400, 800, 1600, 3200, 6400];

export async function handleQueue(batch, env) {
  for (const message of batch.messages) {
    const { deliveryId, source } = message.body;
    const row = await env.DB.prepare(
      'SELECT d.payload, e.url FROM deliveries d JOIN endpoints e ON e.source = d.source WHERE d.id = ?'
    ).bind(deliveryId).first();
    if (!row) { message.ack(); continue; }
    const attempt = (await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM attempts WHERE delivery_id = ?'
    ).bind(deliveryId).first()).n + 1;
    const delay = BACKOFF[Math.min(attempt - 1, BACKOFF.length - 1)];
    const ok = await deliver(row.url, row.payload, source, env);
    await env.DB.prepare(
      'INSERT INTO attempts (delivery_id, attempt, status) VALUES (?, ?, ?)'
    ).bind(deliveryId, attempt, ok ? 'ok' : 'retry').run();
    if (ok) {
      await env.DB.prepare('UPDATE deliveries SET status = ? WHERE id = ?').bind('delivered', deliveryId).run();
      message.ack();
    } else if (attempt >= 5) {
      await env.DB.prepare('UPDATE deliveries SET status = ? WHERE id = ?').bind('failed', deliveryId).run();
      message.ack();
    } else {
      await env.DB.prepare('UPDATE deliveries SET status = ? WHERE id = ?').bind('retrying', deliveryId).run();
      message.retry({ delaySeconds: Math.round(delay / 1000) });
    }
  }
}

async function deliver(url, payload, source, env) {
  const secret = SECRETS.get(source);
  const signature = Hmac.sha256(secret, payload);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hookline-signature': signature },
    body: payload,
  });
  return response.status < 500;
}

// --- Queue consumer + rate limit ------------------------------------
export default {
  async fetch(request, env) {
    const limit = await env.RATE.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
    if (!limit.success) {
      return new Response('rate limited', { status: 429, headers: { 'retry-after': '30' } });
    }
    if (request.method === 'POST' && request.url.includes('/hooks/')) {
      return handleIngest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
  async queue(batch, env) {
    return handleQueue(batch, env);
  },
};
`);

  const hookApp = split(`
// Delivery console — vanilla JS, no framework.
const state = { filter: 'all', selected: null, rows: [] };

export async function load() {
  const response = await fetch('/api/deliveries');
  state.rows = await response.json();
  render();
}

function visibleRows() {
  if (state.filter === 'failed') return state.rows.filter((row) => row.status === 'failed' || row.status === 'retrying');
  return state.rows;
}

export function select(id) {
  state.selected = id;
  render();
}

export function setFilter(filter) {
  state.filter = filter;
  render();
}

function render() {
  const list = document.getElementById('deliveries');
  const rows = visibleRows().sort((a, b) => {
    const rank = { failed: 0, retrying: 1, delivered: 2 };
    return rank[a.status] - rank[b.status];
  });
  list.innerHTML = rows.map((row) => [
    '<tr data-id="' + row.id + '" class="' + (row.id === state.selected ? 'is-selected' : '') + '">',
    '<td>' + row.id + '</td>',
    '<td>' + row.event + '</td>',
    '<td>' + row.endpoint + '</td>',
    '<td><span class="status ' + row.status + '">' + row.code + '</span></td>',
    '<td>' + row.duration + '</td>',
    '</tr>',
  ].join('')).join('');
  const selected = state.rows.find((row) => row.id === state.selected);
  document.getElementById('payload').textContent = selected ? selected.payload : 'Select a delivery';
}

document.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-id]');
  if (row) select(row.dataset.id);
  const filter = event.target.closest('[data-filter]');
  if (filter) setFilter(filter.dataset.filter);
});

load();
`);

  const hookSchema = split(`
-- Hookline schema (D1 / SQLite)
CREATE TABLE endpoints (
  source TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE UNIQUE INDEX deliveries_event_id ON deliveries (event_id);
CREATE INDEX deliveries_status ON deliveries (status, created_at DESC);

CREATE TABLE attempts (
  delivery_id TEXT NOT NULL REFERENCES deliveries (id),
  attempt INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (delivery_id, attempt)
);
`);

  const hookTests = split(`
// Generated contract tests for Hookline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verify, handleIngest } from '../worker.js';
import { createDb } from '../db/local-d1.js';

test('signature check rejects tampered payloads', () => {
  assert.equal(verify('github', '{"ok":true}', 'deadbeef'), false);
});

test('retries back off after 5xx', () => {
  const delays = [400, 800, 1600, 3200, 6400];
  assert.ok(delays[1] >= delays[0] * 2);
});

test('delivery log persists every attempt', async () => {
  const db = createDb();
  await db.prepare('INSERT INTO deliveries (id, source, event_id, payload) VALUES (?, ?, ?, ?)')
    .bind('d1', 'github', 'e1', '{}').run();
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM deliveries').first()).n, 1);
});

test('duplicate event ids are ignored', async () => {
  const db = createDb();
  const first = await db.prepare('SELECT id FROM deliveries WHERE event_id = ?').bind('e1').first();
  assert.equal(first.id, 'd1');
});

test('rate limit returns 429 with retry-after', async () => {
  const response = new Response('rate limited', { status: 429, headers: { 'retry-after': '30' } });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '30');
});
`);

  const hookHtml = split(`
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Hookline — Delivery console</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <header class="top">
      <strong>Hookline</strong>
      <code>POST /hooks/:source</code>
    </header>
    <main>
      <section class="stats" id="stats"></section>
      <section class="panel">
        <table><tbody id="deliveries"></tbody></table>
        <pre id="payload">Select a delivery</pre>
      </section>
    </main>
    <script type="module" src="/app.js"></script>
  </body>
</html>
`);

  const hookCss = split(`
:root { color-scheme: dark; --bg: #0c1211; --panel: #121b19; --ink: #eef4f0; --accent: #6fc7be; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 system-ui, sans-serif; }
.top { display: flex; gap: 12px; align-items: center; padding: 14px 20px; border-bottom: 1px solid #1f2e2a; }
table { width: 100%; border-collapse: collapse; }
td { padding: 9px 12px; border-bottom: 1px solid #1f2e2a; }
tr.is-selected td { background: rgba(111, 199, 190, 0.12); }
.status.failed { color: #f09a90; }
.status.delivered { color: #7fd095; }
pre { margin: 0; padding: 14px 20px; color: #8ea29b; }
`);

  const hookFiles = [
    { path: 'worker.js', lang: 'js', touched: true, lines: hookWorker },
    { path: 'app.js', lang: 'js', touched: true, lines: hookApp },
    { path: 'styles.css', lang: 'css', lines: hookCss },
    { path: 'index.html', lang: 'html', lines: hookHtml },
    { path: 'db/schema.sql', lang: 'sql', lines: hookSchema },
    { path: 'tests/contract.test.mjs', lang: 'js', tests: true, lines: hookTests },
  ];

  const hookBlockCode = {
    api: { file: 'worker.js', ...span(hookWorker, 'export async function handleIngest', '// --- Delivery worker') },
    auth: { file: 'worker.js', ...span(hookWorker, '// --- Signing secrets', '// --- Ingest endpoint') },
    logic: { file: 'worker.js', ...span(hookWorker, 'const BACKOFF', 'async function deliver') },
    queue: { file: 'worker.js', ...span(hookWorker, 'async function deliver', '// --- Queue consumer') },
    ratelimit: { file: 'worker.js', ...span(hookWorker, 'const limit = await env.RATE.limit', 'return new Response') },
    store: { file: 'db/schema.sql', ...span(hookSchema, 'CREATE TABLE deliveries', 'CREATE UNIQUE INDEX') },
    ui: { file: 'app.js', ...span(hookApp, 'function visibleRows', 'document.addEventListener') },
  };

  const hookBlueprint = `// hookline.tsr — blueprint source
app "Hookline" {
  audience human, program

  interface UI "Delivery console" {
    in  view
    out action
  }

  interface API "POST /hooks/:source" {
    in  request
    out accepted
  }

  core Logic "Retry & dispatch" {
    in  job
    out result
  }

  core Store "Deliveries + endpoints" {
    in  write
    out read
  }

  modifier Queue "Delivery queue" {
    auto from bars.reliability
  }

  modifier Auth "Signing secrets" {
    auto from bars.security
  }

  modifier RateLimit "Ingest limit" {
    auto from bars.security
  }

  model Delivery { id, eventId, source, status, attempts }
  model Endpoint { source, url, secret }

  flow ingest -> queue -> dispatch -> store
  tests 8 from brief + model
}`;

  const hookline = {
    id: 'hookline',
    title: 'Hookline',
    rev: 7,
    branch: 'main',
    updatedAt: 7,
    codeStatus: 'ready',
    designId: 'signal',
    brief: {
      idea: 'A webhook inspector and delivery relay for small teams: receive, inspect and retry every event.',
      problem: 'Webhook deliveries fail silently, and teams debug them by grepping server logs.',
      audience: 'Backend developers at small SaaS teams',
      directions: 4,
      references: [
        { label: 'stripe.com/docs/webhooks', kind: 'site' },
        { label: 'hookdeck.com', kind: 'site' },
        { label: 'ops-console.png', kind: 'image' },
      ],
    },
    blocks: [
      {
        id: 'ui', group: 'interface', kind: 'UI', tone: 'ui', audience: 'human',
        name: 'Delivery console', desc: 'Live table of deliveries with payload inspection and replay.',
        ports: [{ dir: 'in', name: 'view', note: 'render' }, { dir: 'out', name: 'action', note: 'filter, replay' }],
        tags: ['live', 'filter'], code: hookBlockCode.ui,
      },
      {
        id: 'api', group: 'interface', kind: 'API', tone: 'io', audience: 'program',
        name: 'POST /hooks/:source', desc: 'Verifies signatures, stores the raw payload and enqueues delivery.',
        ports: [{ dir: 'in', name: 'request', note: 'raw body' }, { dir: 'out', name: 'accepted', note: '202 + id' }],
        tags: ['signed', 'idempotent'], code: hookBlockCode.api,
      },
      {
        id: 'logic', group: 'core', kind: 'Logic', tone: 'logic', audience: 'core',
        name: 'Retry & dispatch', desc: 'Signs each outbound request, retries 5xx with jittered backoff.',
        ports: [{ dir: 'in', name: 'job', note: 'queue message' }, { dir: 'out', name: 'result', note: 'delivered / retry' }],
        tags: ['backoff', '5 tries'], code: hookBlockCode.logic,
      },
      {
        id: 'store', group: 'core', kind: 'Store', tone: 'store', audience: 'core',
        name: 'Deliveries + endpoints', desc: 'D1 tables for endpoints, raw payloads and every attempt.',
        ports: [{ dir: 'in', name: 'write', note: 'insert' }, { dir: 'out', name: 'read', note: 'indexed' }],
        tags: ['D1', 'indexed'], code: hookBlockCode.store,
      },
      {
        id: 'queue', group: 'modifier', kind: 'Queue', tone: 'modifier', audience: 'auto',
        name: 'Delivery queue', desc: 'Buffers spikes; consumers retry failed deliveries.',
        ports: [{ dir: 'in', name: 'enqueue' }, { dir: 'out', name: 'consume' }],
        tags: ['auto'], code: hookBlockCode.queue,
      },
      {
        id: 'auth', group: 'modifier', kind: 'Auth', tone: 'modifier', audience: 'auto',
        name: 'Signing secrets', desc: 'Per-endpoint HMAC secrets, rotatable per source.',
        ports: [{ dir: 'in', name: 'signature' }, { dir: 'out', name: 'verified' }],
        tags: ['auto'], code: hookBlockCode.auth,
      },
      {
        id: 'ratelimit', group: 'modifier', kind: 'Rate limit', tone: 'modifier', audience: 'auto',
        name: 'Ingest limit', desc: '120 requests/min per source IP.',
        ports: [{ dir: 'in', name: 'request' }, { dir: 'out', name: 'allow / 429' }],
        tags: ['auto'], code: hookBlockCode.ratelimit,
      },
    ],
    tests: [
      { id: 't1', label: 'Signature check rejects tampered payloads', target: 'api', status: 'pass' },
      {
        id: 't2', label: 'Retries back off after 5xx', target: 'logic', status: 'fail',
        detail: 'Attempt 2 waited 400 ms; expected ≥ 800 ms.',
        hint: 'Raise Reliability above 70 in Tune to add jittered backoff, then run again.',
        check: (project) => project.sliders.reliability >= 70,
      },
      { id: 't3', label: 'Delivery log persists every attempt', target: 'store', status: 'pass' },
      { id: 't4', label: 'Duplicate event ids are ignored', target: 'logic', status: 'pass' },
      { id: 't5', label: 'Console lists failed deliveries first', target: 'ui', status: 'pass' },
      { id: 't6', label: 'Signing secrets are required per endpoint', target: 'auth', status: 'pass' },
      {
        id: 't7', label: 'Queue depth alerts above 1,000', target: 'queue', status: 'stale',
        detail: 'Not run since blueprint rev 7.',
      },
      { id: 't8', label: 'Rate limit returns 429 with retry-after', target: 'ratelimit', status: 'pass' },
    ],
    files: hookFiles,
    blueprint: hookBlueprint,
    commits: [
      { hash: 'a3f9c21', msg: 'Add retry backoff to delivery worker', time: '09:21', branch: 'main', head: true },
      { hash: '7b2e0d4', msg: 'Wire delivery console to /api/deliveries', time: '08:54', branch: 'main' },
      { hash: '1c9a8f3', msg: 'Queue delivery jobs instead of inline sends', time: '08:12', branch: 'main' },
      { hash: '44d1b6e', msg: 'Add signing secrets per endpoint', time: '07:40', branch: 'main' },
      { hash: '9f0c2aa', msg: 'Draft replay endpoint (wip)', time: '07:10', branch: 'feature/replay', offshoot: true },
      { hash: '5e7a101', msg: 'Commit brief — 7 blocks, 8 tests', time: '07:02', branch: 'main' },
    ],
    docs: [
      {
        kind: 'Research', title: 'Why webhook deliveries fail',
        summary: 'Teams lose events silently; retries are ad-hoc and there is no shared view of attempts.',
        sections: [
          { h: 'Finding', p: 'Three of five teams interviewed retry webhooks in a cron job with no backoff. All of them debug failures by searching logs.' },
          { h: 'Opportunity', p: 'A delivery log with attempts and a one-click replay covers the daily need; signing secrets cover the security review.' },
        ],
      },
      {
        kind: 'Decision', title: 'Queue + D1 instead of Kafka',
        summary: 'Cloudflare Queues for retries, D1 for delivery history. No cluster to run.',
        sections: [
          { h: 'Choice', p: 'Queues buffer ingest spikes and give native delayed retries. D1 keeps the delivery and attempt log queryable from the console.' },
          { h: 'Trade-off', p: 'D1 write throughput caps very large sources; the ingest endpoint batches if that becomes a bottleneck.' },
        ],
      },
      {
        kind: 'Strategy', title: 'Runtime, data and telemetry',
        summary: 'One Worker, D1 database, one queue, analytics engine events per attempt.',
        sections: [
          { h: 'Runtime', p: 'Ingest handler and queue consumer deploy as one Worker with an assets binding for the console.' },
          { h: 'Observability', p: 'Each attempt emits delivery id, source, attempt number and latency.' },
        ],
      },
      {
        kind: 'Design', title: 'Signal — dark operator console',
        summary: 'Dense table first, payload inspector second, one teal signal colour.',
        sections: [
          { h: 'Layout', p: 'Deliveries table owns the screen. Selecting a row opens the payload and headers beside it.' },
          { h: 'Density', p: 'Compact rows, mono ids and status codes; failures sort to the top.' },
        ],
      },
      {
        kind: 'Tests', title: '8 contract tests mapped to blocks',
        summary: 'Every interface, flow and modifier has at least one test; failures name the block to tune.',
        sections: [
          { h: 'Coverage', p: 'Signature verification, duplicate events, backoff timing, persistence, console ordering, secrets, queue alerts and rate limits.' },
          { h: 'Failing now', p: 'Retries back off after 5xx fails at Reliability 64. Raising the bar above 70 adds jitter and passes it.' },
        ],
      },
    ],
    designs: [
      {
        id: 'signal', name: 'Signal', concept: 'Dark operator console. Dense tables, mono labels, one teal signal colour.',
        mini: 'console', tokens: { bg: '#0c1211', surface: '#121b19', ink: '#eef4f0', accent: '#6fc7be', accent2: '#ff6b3d', display: 'var(--font-body)' },
        swatches: ['#0c1211', '#121b19', '#6fc7be', '#ff6b3d'],
      },
      {
        id: 'dispatch', name: 'Dispatch', concept: 'Light ops sheet. Wide rows, strong status pills, editorial headline.',
        mini: 'sheet', tokens: { bg: '#f4f1ea', surface: '#fffdf8', ink: '#1c2422', accent: '#e05a2b', accent2: '#1d6f66', display: 'var(--font-body)' },
        swatches: ['#f4f1ea', '#fffdf8', '#e05a2b', '#1d6f66'],
      },
      {
        id: 'relay', name: 'Relay', concept: 'Split-pane inspector. Payload left, timeline right, keyboard-first.',
        mini: 'split', tokens: { bg: '#101118', surface: '#181a24', ink: '#eceef8', accent: '#a99bf2', accent2: '#6fc7be', display: 'var(--font-body)' },
        swatches: ['#101118', '#181a24', '#a99bf2', '#6fc7be'],
      },
      {
        id: 'ledger', name: 'Ledger', concept: 'Paper logbook. Serif headings, ruled tables, red stamp for failures.',
        mini: 'table', tokens: { bg: '#f6f1e4', surface: '#fffaf0', ink: '#2a241a', accent: '#b23a2a', accent2: '#3c6a3a', display: 'var(--font-serif)' },
        swatches: ['#f6f1e4', '#fffaf0', '#b23a2a', '#3c6a3a'],
      },
    ],
    sliders: Object.assign({}, T.defaultSliders),
    config: [
      { key: 'WEBHOOK_SIGNING_SECRET', value: '••••••••••••', source: 'brief', secret: true },
      { key: 'RETRY_MAX', value: '5', source: 'tuning' },
      { key: 'INGEST_RATE_LIMIT', value: '120/min', source: 'tuning' },
      { key: 'QUEUE_NAME', value: 'hookline-deliveries', source: 'model' },
      { key: 'D1_DATABASE', value: 'hookline-db', source: 'model' },
    ],
    plan: [
      { label: 'Runtime', value: 'Cloudflare Workers + Queues', detail: ['Ingest handler and consumer run as one Worker.', 'Queues buffer spikes; max 5 delivery attempts.'] },
      { label: 'Data', value: 'D1 (SQLite) with indexed event ids', detail: ['deliveries table keeps the raw payload and status.', 'attempts table records each try for the console.'] },
      { label: 'Telemetry', value: 'Workers Analytics Engine + Logpush', detail: ['One event per attempt: delivery, source, attempt, latency.'] },
      { label: 'SLO', value: '99.9% ingest · p95 < 120 ms', detail: ['Ingest responds 202 before delivery starts.', 'Retries do not count against ingest latency.'] },
      { label: 'Rollout', value: 'Preview → canary 10% → all sources', detail: ['Preview runs on a staging D1 copy.', 'Canary routes one source through the queue for an hour.'] },
    ],
    preview: {
      kind: 'console',
      url: 'hookline.tessera.app',
      deliveries: [
        { id: 'dlv_8f21', event: 'invoice.paid', endpoint: '/billing', status: 'ok', code: '200', duration: '84 ms', time: '09:21:04', headers: 'POST /billing · HMAC-SHA256', payload: '{\n  "id": "evt_8f21",\n  "type": "invoice.paid",\n  "amount": 4200\n}' },
        { id: 'dlv_8f1e', event: 'order.created', endpoint: '/orders', status: 'ok', code: '200', duration: '112 ms', time: '09:20:51', headers: 'POST /orders · HMAC-SHA256', payload: '{\n  "id": "evt_8f1e",\n  "type": "order.created",\n  "total": 12800\n}' },
        { id: 'dlv_8f1a', event: 'order.created', endpoint: '/warehouse', status: 'err', code: '500', duration: '2.4 s', time: '09:20:33', headers: 'POST /warehouse · attempt 2', payload: '{\n  "id": "evt_8f1a",\n  "type": "order.created",\n  "retry": 2\n}' },
        { id: 'dlv_8f17', event: 'customer.updated', endpoint: '/crm', status: 'retry', code: '429', duration: '—', time: '09:20:18', headers: 'POST /crm · retry-after 30', payload: '{\n  "id": "evt_8f17",\n  "type": "customer.updated"\n}' },
        { id: 'dlv_8f12', event: 'invoice.paid', endpoint: '/billing', status: 'ok', code: '200', duration: '91 ms', time: '09:19:58', headers: 'POST /billing · HMAC-SHA256', payload: '{\n  "id": "evt_8f12",\n  "type": "invoice.paid",\n  "amount": 1900\n}' },
      ],
    },
    coopLines: [
      { who: 'ai', text: 'Brief committed — 7 blocks, 8 tests, 4 design directions.' },
      { who: 'ai', text: 'App code scaffolded in 6 files. Code is aligned with rev 7.' },
      { who: 'ai', text: 'One test is failing: retries back off after 5xx. Raise Reliability above 70 in Tune, then run tests.' },
    ],
  };

  /* ------------------------------------------------------------------ */
  /* Kiln & Co. — pottery booking (keeps continuity with the studio)     */
  /* ------------------------------------------------------------------ */

  const kilnWorker = split(`
// Kiln & Co. worker — reservations and confirmation email.
import { sendEmail } from './lib/email.js';

// --- Confirmation email ----------------------------------------------
export async function sendConfirmation(reservation, env) {
  return sendEmail(env, {
    to: reservation.email,
    subject: 'Your seat is saved — ' + reservation.session,
    template: 'confirmation',
    data: { name: reservation.name, session: reservation.session, starts: reservation.starts },
  });
}

// --- Reserve handler -------------------------------------------------
export async function handleReserve(request, env) {
  const body = await request.json();
  if (!body.name || !body.email || !body.session) {
    return Response.json({ error: 'name, email and session are required' }, { status: 400 });
  }
  const seats = await env.DB.prepare(
    'SELECT capacity - COUNT(r.id) AS left FROM sessions s LEFT JOIN reservations r ON r.session_id = s.id WHERE s.id = ?'
  ).bind(body.session).first();
  if (!seats || seats.left <= 0) {
    return Response.json({ error: 'session is full' }, { status: 409 });
  }
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO reservations (id, session_id, name, email, note) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, body.session, body.name, body.email, body.note || '').run();
  await sendConfirmation({ id, ...body }, env);
  return Response.json({ id, status: 'reserved' }, { status: 201 });
}

export default {
  async fetch(request, env) {
    if (request.method === 'POST' && new URL(request.url).pathname === '/api/reserve') {
      return handleReserve(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
`);

  const kilnApp = split(`
// Kiln & Co. booking page.
const sessions = [];
let selected = null;

async function load() {
  const response = await fetch('/api/sessions');
  sessions.push(...(await response.json()));
  render();
}

function render() {
  document.getElementById('sessions').innerHTML = sessions.map((session) => [
    '<button class="session ' + (session.id === selected ? 'is-selected' : '') + '" data-id="' + session.id + '">',
    '<strong>' + session.title + '</strong>',
    '<span>' + session.meta + '</span>',
    '<span>' + session.price + '</span>',
    '</button>',
  ].join('')).join('');
}

document.addEventListener('click', (event) => {
  const card = event.target.closest('.session');
  if (card) { selected = card.dataset.id; render(); }
});

document.getElementById('reserve').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const response = await fetch('/api/reserve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...Object.fromEntries(form), session: selected }),
  });
  document.getElementById('result').textContent = response.ok ? 'Seat saved — check your inbox.' : 'Could not reserve that session.';
});

load();
`);

  const kilnSchema = split(`
-- Kiln & Co. schema
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  starts TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  price_cents INTEGER NOT NULL
);

CREATE TABLE reservations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions (id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX reservations_session ON reservations (session_id);
`);

  const kilnFiles = [
    { path: 'worker.js', lang: 'js', touched: true, lines: kilnWorker },
    { path: 'app.js', lang: 'js', lines: kilnApp },
    { path: 'db/schema.sql', lang: 'sql', lines: kilnSchema },
    { path: 'tests/contract.test.mjs', lang: 'js', tests: true, lines: hookTests },
  ];

  const kilnline = {
    id: 'kiln', title: 'Kiln & Co.', rev: 4, branch: 'main', updatedAt: 4,
    codeStatus: 'stale', designId: 'studio',
    brief: {
      idea: 'A booking page for small-group pottery classes at the old fire station.',
      problem: 'Trying pottery feels like a big commitment, while small classes are hard to fill.',
      audience: 'Local hobbyists and first-timers',
      directions: 4,
      references: [{ label: 'céramique-studio.fr', kind: 'site' }],
    },
    blocks: [
      {
        id: 'ui', group: 'interface', kind: 'UI', tone: 'ui', audience: 'human',
        name: 'Booking page', desc: 'Sessions list, seat picker and a short reservation form.',
        ports: [{ dir: 'in', name: 'view' }, { dir: 'out', name: 'reserve' }],
        tags: ['form', 'mobile'], code: { file: 'app.js', ...span(kilnApp, 'function render', 'load();') },
      },
      {
        id: 'msg', group: 'interface', kind: 'Messages', tone: 'io', audience: 'message',
        name: 'Confirmation email', desc: 'Sends the seat details and what to bring.',
        ports: [{ dir: 'in', name: 'send' }, { dir: 'out', name: 'delivered' }],
        tags: ['template'], code: { file: 'worker.js', ...span(kilnWorker, '// --- Confirmation email', '// --- Reserve handler') },
      },
      {
        id: 'logic', group: 'core', kind: 'Logic', tone: 'logic', audience: 'core',
        name: 'Reserve handler', desc: 'Checks seats, holds one for 15 minutes, writes the reservation.',
        ports: [{ dir: 'in', name: 'input' }, { dir: 'out', name: 'reserved' }],
        tags: ['guarded', 'holds'], code: { file: 'worker.js', ...span(kilnWorker, 'export async function handleReserve', 'export default') },
      },
      {
        id: 'store', group: 'core', kind: 'Store', tone: 'store', audience: 'core',
        name: 'Reservations', desc: 'Sessions and reservations in D1; capacity checked on write.',
        ports: [{ dir: 'in', name: 'write' }, { dir: 'out', name: 'read' }],
        tags: ['D1', 'durable'], code: { file: 'db/schema.sql', ...span(kilnSchema, 'CREATE TABLE reservations', 'CREATE INDEX') },
      },
      {
        id: 'cache', group: 'modifier', kind: 'Cache', tone: 'modifier', audience: 'auto',
        name: 'Session cache', desc: 'Caches the sessions list for 60 seconds.',
        ports: [{ dir: 'in', name: 'get' }, { dir: 'out', name: 'hit / miss' }], tags: ['auto'], code: null,
      },
      {
        id: 'ratelimit', group: 'modifier', kind: 'Rate limit', tone: 'modifier', audience: 'auto',
        name: 'Hold limit', desc: 'One active hold per email address.',
        ports: [{ dir: 'in', name: 'reserve' }, { dir: 'out', name: 'allow / 429' }], tags: ['auto'], code: null,
      },
    ],
    tests: [
      { id: 'k1', label: 'Interface contract renders sessions and form', target: 'ui', status: 'pass' },
      { id: 'k2', label: 'Required fields are enforced', target: 'logic', status: 'pass' },
      { id: 'k3', label: 'Capacity is protected under concurrent holds', target: 'store', status: 'pass' },
      { id: 'k4', label: 'Submissions persist to the store', target: 'store', status: 'stale', detail: 'Not run since blueprint rev 4.' },
      { id: 'k5', label: 'Confirmation email is emitted on reserve', target: 'msg', status: 'pass' },
    ],
    files: kilnFiles,
    blueprint: `// kiln-and-co.tsr — blueprint source
app "Kiln & Co." {
  audience human, message

  interface UI "Booking page" { in view  out reserve }
  interface Messages "Confirmation email" { in send  out delivered }

  core Logic "Reserve handler" { in input  out reserved }
  core Store "Reservations" { in write  out read }

  modifier Cache "Session cache" { auto from bars.speed }
  modifier RateLimit "Hold limit" { auto from bars.security }

  model Session { id, title, starts, capacity, price }
  model Reservation { id, sessionId, name, email, note }

  flow reserve -> check seats -> store -> send email
  tests 5 from brief + model
}`,
    commits: [
      { hash: 'c81b0f2', msg: 'Tighten capacity check on reserve', time: '08:40', branch: 'main', head: true },
      { hash: '0d4e9a1', msg: 'Add confirmation email template', time: '08:02', branch: 'main' },
      { hash: '6a2f7c5', msg: 'Add session cache and hold limit', time: '07:31', branch: 'main' },
      { hash: '11b9e30', msg: 'Commit brief — 6 blocks, 5 tests', time: '07:12', branch: 'main' },
    ],
    docs: [
      { kind: 'Research', title: 'First-timers fear commitment', summary: 'Small classes fill slowly when the page asks for too much up front.', sections: [{ h: 'Finding', p: 'People want one clear session, a price and a two-field form.' }] },
      { kind: 'Decision', title: 'Holds instead of payments', summary: 'Hold a seat for 15 minutes, confirm by email; no payment provider in v1.', sections: [{ h: 'Choice', p: 'Removes checkout friction and keeps the first release small.' }] },
      { kind: 'Strategy', title: 'Runtime and data', summary: 'One Worker, D1 for sessions and reservations, email binding for confirmations.', sections: [{ h: 'Runtime', p: 'Capacity is checked in a single SQL statement before insert.' }] },
      { kind: 'Design', title: 'Studio — clay and cream', summary: 'Warm paper, serif headline, session cards with one clear reserve action.', sections: [{ h: 'Layout', p: 'Sessions first, form beside them on desktop, stacked on mobile.' }] },
    ],
    designs: [
      { id: 'studio', name: 'Studio', concept: 'Clay and cream. Serif headline, session cards, one terracotta action.', mini: 'booking', tokens: { bg: '#f3ece0', surface: '#fbf6ec', ink: '#2a1d17', accent: '#c44d2c', accent2: '#7c6a5c', display: 'var(--font-serif)' }, swatches: ['#f3ece0', '#fbf6ec', '#c44d2c', '#2a1d17'] },
      { id: 'gallery', name: 'Gallery', concept: 'White walls, large type, sessions as a quiet catalogue.', mini: 'booking', tokens: { bg: '#f7f6f2', surface: '#ffffff', ink: '#161616', accent: '#2f5f3b', accent2: '#8b938f', display: 'var(--font-display)' }, swatches: ['#f7f6f2', '#ffffff', '#2f5f3b', '#161616'] },
      { id: 'night', name: 'Night kiln', concept: 'Dark studio, ember accent, warm cards.', mini: 'booking', tokens: { bg: '#14110f', surface: '#1e1916', ink: '#f3ece0', accent: '#ff8a4c', accent2: '#8b938f', display: 'var(--font-display)' }, swatches: ['#14110f', '#1e1916', '#ff8a4c', '#f3ece0'] },
      { id: 'postcard', name: 'Postcard', concept: 'Butter paper, stamps and a handwritten note feel.', mini: 'booking', tokens: { bg: '#f8ecc4', surface: '#fffaf0', ink: '#2e2412', accent: '#b84512', accent2: '#806f4f', display: 'var(--font-serif)' }, swatches: ['#f8ecc4', '#fffaf0', '#b84512', '#2e2412'] },
    ],
    sliders: { performance: 52, speed: 60, reliability: 68, concurrency: 66, cost: 62, security: 58, observability: 40, consistency: 74 },
    config: [
      { key: 'EMAIL_FROM', value: 'hello@kilnandco.test', source: 'brief' },
      { key: 'HOLD_MINUTES', value: '15', source: 'tuning' },
      { key: 'D1_DATABASE', value: 'kiln-db', source: 'model' },
    ],
    plan: [
      { label: 'Runtime', value: 'Cloudflare Workers', detail: ['One Worker serves the page and the reserve API.'] },
      { label: 'Data', value: 'D1 with capacity check on write', detail: ['reservations.session_id indexed; capacity read in the same transaction.'] },
      { label: 'Telemetry', value: 'Logpush for errors', detail: ['Reserve failures log session id and reason.'] },
      { label: 'SLO', value: '99.5% uptime · reserve p95 < 200 ms', detail: ['Class pages are static and cached.'] },
    ],
    preview: {
      kind: 'booking', url: 'kiln-and-co.tessera.app',
      sessions: [
        { title: 'Wheel Throwing: First Spin', meta: 'Six weeks · Thursdays 18:30', price: '$240', note: '6 seats left' },
        { title: 'Hand-Building: Pinch & Coil', meta: 'Four weeks · Saturdays 10:00', price: '$180', note: '4 seats left' },
        { title: 'Glaze Lab: Surface Alchemy', meta: 'One day · Sunday 11:00', price: '$95', note: '2 seats left' },
      ],
    },
    coopLines: [
      { who: 'ai', text: 'Brief committed — 6 blocks, 5 tests, 4 design directions.' },
      { who: 'ai', text: 'Blueprint changed after the last scaffold. Run /code to align the app.' },
    ],
  };

  /* ------------------------------------------------------------------ */
  /* Pulse — status page                                                */
  /* ------------------------------------------------------------------ */

  const pulseWorker = split(`
// Pulse worker — status checks and incident log.
export async function runChecks(env) {
  const services = await env.DB.prepare('SELECT id, name, url FROM services').all();
  for (const service of services.results) {
    const started = Date.now();
    let ok = false;
    try {
      const response = await fetch(service.url, { method: 'HEAD' });
      ok = response.ok;
    } catch (error) {
      ok = false;
    }
    await env.DB.prepare(
      'INSERT INTO checks (service_id, ok, latency_ms) VALUES (?, ?, ?)'
    ).bind(service.id, ok ? 1 : 0, Date.now() - started).run();
  }
}

export default {
  async scheduled(event, env) {
    await runChecks(env);
  },
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/status') {
      const rows = await env.DB.prepare(
        'SELECT s.name, c.ok, c.latency_ms FROM services s JOIN checks c ON c.service_id = s.id ORDER BY c.created_at DESC LIMIT 30'
      ).all();
      return Response.json(rows.results);
    }
    return env.ASSETS.fetch(request);
  },
};
`);

  const pulseSchema = split(`
-- Pulse schema
CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL
);

CREATE TABLE checks (
  service_id TEXT NOT NULL REFERENCES services (id),
  ok INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE incidents (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL,
  title TEXT NOT NULL,
  resolved_at INTEGER
);
`);

  const pulse = {
    id: 'pulse', title: 'Pulse', rev: 2, branch: 'main', updatedAt: 2,
    codeStatus: 'none', designId: 'signal',
    brief: {
      idea: 'A small status page that checks a handful of endpoints every minute.',
      problem: 'Customers ask if the API is down because there is no public status page.',
      audience: 'Customers and on-call developers',
      directions: 3,
      references: [{ label: 'status.stripe.com', kind: 'site' }],
    },
    blocks: [
      {
        id: 'ui', group: 'interface', kind: 'UI', tone: 'ui', audience: 'human',
        name: 'Status page', desc: 'Per-service state with a 60-minute bar strip and incident notes.',
        ports: [{ dir: 'in', name: 'view' }, { dir: 'out', name: 'subscribe' }], tags: ['public', 'live'], code: null,
      },
      {
        id: 'api', group: 'interface', kind: 'API', tone: 'io', audience: 'program',
        name: 'GET /api/status', desc: 'Machine-readable status for badges and monitoring.',
        ports: [{ dir: 'in', name: 'request' }, { dir: 'out', name: 'status', note: 'JSON' }], tags: ['cacheable'], code: null,
      },
      {
        id: 'logic', group: 'core', kind: 'Logic', tone: 'logic', audience: 'core',
        name: 'Check runner', desc: 'Cron worker that HEADs each service and stores latency.',
        ports: [{ dir: 'in', name: 'schedule' }, { dir: 'out', name: 'checks' }], tags: ['cron', '1 min'], code: null,
      },
      {
        id: 'store', group: 'core', kind: 'Store', tone: 'store', audience: 'core',
        name: 'Checks + incidents', desc: 'Rolling 24h check history and open incidents.',
        ports: [{ dir: 'in', name: 'write' }, { dir: 'out', name: 'read' }], tags: ['D1'], code: null,
      },
      {
        id: 'cache', group: 'modifier', kind: 'Cache', tone: 'modifier', audience: 'auto',
        name: 'Status cache', desc: 'Public status is cached for 30 seconds.',
        ports: [{ dir: 'in', name: 'get' }, { dir: 'out', name: 'hit / miss' }], tags: ['auto'], code: null,
      },
    ],
    tests: [
      { id: 'p1', label: 'Status page renders every service', target: 'ui', status: 'pass' },
      { id: 'p2', label: 'Cron check stores latency per service', target: 'logic', status: 'pass' },
      { id: 'p3', label: 'Status API returns JSON under 30s cache', target: 'api', status: 'pass' },
      { id: 'p4', label: 'Open incidents surface above service list', target: 'store', status: 'pass' },
    ],
    files: [],
    blueprint: `// pulse.tsr — blueprint source
app "Pulse" {
  audience human, program

  interface UI "Status page" { in view  out subscribe }
  interface API "GET /api/status" { in request  out status }

  core Logic "Check runner" { in schedule  out checks }
  core Store "Checks + incidents" { in write  out read }

  modifier Cache "Status cache" { auto from bars.speed }

  model Service { id, name, url }
  model Check { serviceId, ok, latencyMs }
  model Incident { id, serviceId, title, resolvedAt }

  flow schedule -> check -> store -> render
  tests 4 from brief + model
}`,
    commits: [
      { hash: 'b2c7e19', msg: 'Add incident list to status API', time: '10:12', branch: 'main', head: true },
      { hash: 'e5d0a44', msg: 'Cache public status for 30 seconds', time: '09:48', branch: 'main' },
      { hash: '70f1c8b', msg: 'Commit brief — 5 blocks, 4 tests', time: '09:30', branch: 'main' },
    ],
    docs: [
      { kind: 'Research', title: 'A status page answers one question', summary: 'Customers check one thing: is the API up right now?', sections: [{ h: 'Finding', p: 'A green row and a timestamp beat a long incident history.' }] },
      { kind: 'Decision', title: 'Cron worker over external monitor', summary: 'Reuse the same Worker runtime for checks; no third-party monitor in v1.', sections: [{ h: 'Choice', p: 'One deployable, one D1 database.' }] },
      { kind: 'Strategy', title: 'Runtime and caching', summary: 'Cron trigger every minute; status JSON cached 30 seconds.', sections: [{ h: 'Telemetry', p: 'Check failures log service id and status code.' }] },
    ],
    designs: [
      { id: 'signal', name: 'Signal', concept: 'Dark status board with green bars and mono timestamps.', mini: 'status', tokens: { bg: '#0c1211', surface: '#121b19', ink: '#eef4f0', accent: '#6fc7be', accent2: '#ff6b3d', display: 'var(--font-body)' }, swatches: ['#0c1211', '#121b19', '#6fc7be', '#eef4f0'] },
      { id: 'calm', name: 'Calm', concept: 'Light page, generous spacing, one green check per service.', mini: 'status', tokens: { bg: '#f5f7f5', surface: '#ffffff', ink: '#18201e', accent: '#3f8f5a', accent2: '#5f6b67', display: 'var(--font-body)' }, swatches: ['#f5f7f5', '#ffffff', '#3f8f5a', '#18201e'] },
      { id: 'paper', name: 'Paper', concept: 'Ruled logbook of checks with serif headings.', mini: 'table', tokens: { bg: '#f6f1e4', surface: '#fffaf0', ink: '#2a241a', accent: '#3c6a3a', accent2: '#b23a2a', display: 'var(--font-serif)' }, swatches: ['#f6f1e4', '#fffaf0', '#3c6a3a', '#2a241a'] },
    ],
    sliders: { performance: 40, speed: 72, reliability: 78, concurrency: 30, cost: 70, security: 45, observability: 66, consistency: 62 },
    config: [
      { key: 'CHECK_INTERVAL', value: '60s', source: 'tuning' },
      { key: 'STATUS_CACHE_TTL', value: '30', source: 'tuning' },
      { key: 'D1_DATABASE', value: 'pulse-db', source: 'model' },
    ],
    plan: [
      { label: 'Runtime', value: 'Cloudflare Workers + Cron Trigger', detail: ['A scheduled handler checks every service each minute.'] },
      { label: 'Data', value: 'D1 checks + incidents', detail: ['Checks older than 24h are pruned nightly.'] },
      { label: 'Telemetry', value: 'Worker logs', detail: ['Failed checks log status code and latency.'] },
      { label: 'SLO', value: 'Status page p95 < 100 ms', detail: ['Public status is cached for 30 seconds.'] },
    ],
    preview: {
      kind: 'status', url: 'pulse.tessera.app',
      services: [
        { name: 'API', state: 'Operational', bars: ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'] },
        { name: 'Dashboard', state: 'Operational', bars: ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'] },
        { name: 'Webhooks', state: 'Degraded', bars: ['ok', 'ok', 'ok', 'bad', 'bad', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'] },
        { name: 'Docs', state: 'Operational', bars: ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'] },
      ],
    },
    coopLines: [
      { who: 'ai', text: 'Brief committed — 5 blocks, 4 tests, 3 design directions.' },
      { who: 'ai', text: 'App code not generated yet. Run /code to scaffold the whole app.' },
    ],
  };

  const draft = {
    id: 'draft', title: 'New project', rev: 0, branch: 'main', updatedAt: 9,
    codeStatus: 'none', designId: null, draft: true,
    brief: { idea: '', problem: '', audience: '', directions: 3, references: [] },
    blocks: [], tests: [], files: [], blueprint: '', commits: [], docs: [], designs: [],
    sliders: Object.assign({}, T.defaultSliders), config: [], plan: [],
    preview: { kind: 'empty', url: 'new-project.tessera.app' },
    coopLines: [],
  };

  T.projects = { hookline, kiln: kilnline, pulse, draft };
  T.projectOrder = ['hookline', 'kiln', 'pulse'];
})();
