import { BLOCK_BY_KEY, MODIFIER_KEYS } from '../data/config';
import type {
  AppModel,
  AppSpec,
  BlockConnection,
  BlockDef,
  BlockKey,
  BlockOverride,
  CodeLine,
  CompiledProgram,
  CustomBlock,
  OptionalMap,
  Sliders,
} from '../types';
import { computeClosure } from './closure';
import { resolveModel } from './model';
import {
  buildStrategy,
  cacheTtl,
  high,
  latencyTarget,
  maxed,
  recommendedRuntime,
  resolveRuntimeFacts,
  targetForFacts,
} from './strategy';

/* ------------------------------------------------------------------ */
/* Naming helpers                                                      */
/* ------------------------------------------------------------------ */

function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
}

function pascal(input: string): string {
  return words(input)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

function camel(input: string): string {
  const p = pascal(input);
  return p.charAt(0).toLowerCase() + p.slice(1);
}

function titleCase(input: string): string {
  return words(input)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function singular(input: string): string {
  if (/ies$/i.test(input)) return input.replace(/ies$/i, 'y');
  if (/(ses|xes|zes|ches|shes)$/i.test(input)) return input.slice(0, -2);
  if (/s$/i.test(input) && !/ss$/i.test(input)) return input.slice(0, -1);
  return input;
}

const COLLECTION_NOUNS: Record<string, string> = {
  checkins: 'Habit',
  reservations: 'Reservation',
  preorders: 'Preorder',
  memberships: 'Membership',
  tickets: 'Ticket',
  requests: 'Request',
  orders: 'Order',
  shifts: 'Shift',
  circles: 'Circle',
};

function nounFor(collection: string): string {
  return COLLECTION_NOUNS[collection] ?? pascal(singular(collection));
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function clock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/* ------------------------------------------------------------------ */
/* Code formatting helpers                                             */
/* ------------------------------------------------------------------ */

function wrapList(prefix: string, cont: string, items: string[], max = 76): string[] {
  const lines: string[] = [];
  let current = prefix;
  let hasItem = false;
  items.forEach((item, index) => {
    const token = item + (index < items.length - 1 ? ',' : '');
    if (!hasItem) {
      current += token;
      hasItem = true;
    } else if ((current + ' ' + token).length <= max) {
      current += ' ' + token;
    } else {
      lines.push(current);
      current = cont + token;
    }
  });
  if (hasItem) lines.push(current);
  return lines;
}

function wrapString(prefix: string, cont: string, value: string, max = 58): string[] {
  const chunks: string[] = [];
  let current = '';
  value
    .split(/\s+/)
    .filter(Boolean)
    .forEach((word) => {
      if (!current) current = word;
      else if ((current + ' ' + word).length <= max) current += ' ' + word;
      else {
        chunks.push(current);
        current = word;
      }
    });
  if (current) chunks.push(current);
  if (!chunks.length) return [`${prefix}""`];
  return chunks.map((chunk, index) => (index === 0 ? prefix : `${cont}+ `) + JSON.stringify(chunk));
}

function dedupe(items: string[]): string[] {
  return [...new Set(items)];
}

function tune(dirs: string[]): string {
  return `  tune     ${dedupe(dirs).join(', ')}`;
}

/* ------------------------------------------------------------------ */
/* Optional block recommendations                                      */
/* ------------------------------------------------------------------ */

export function recommendedOptional(spec: AppSpec, sliders: Sliders): BlockKey[] {
  const recs: BlockKey[] = [];
  if (high(sliders.speed) || sliders.performance >= 76) recs.push('cache');
  if (sliders.reliability >= 74 || sliders.concurrency >= 72) recs.push('queue');
  if (sliders.concurrency >= 78) recs.push('realtime');
  if (sliders.security >= 78) recs.push('auth');
  if (sliders.security >= 68) recs.push('ratelimit');
  if (sliders.observability >= 64) recs.push('telemetry');
  if (spec.items.length >= 4 && sliders.performance >= 70) recs.push('search');
  return recs;
}

export function autoOptional(spec: AppSpec, sliders: Sliders): OptionalMap {
  const next: OptionalMap = {};
  recommendedOptional(spec, sliders).forEach((key) => {
    next[key] = { source: 'auto' };
  });
  return next;
}

export function withManualBoosters(base: OptionalMap, boosters: BlockKey[]): OptionalMap {
  const next: OptionalMap = { ...base };
  boosters.forEach((key) => {
    if (MODIFIER_KEYS.includes(key)) next[key] = { source: 'manual' };
  });
  return next;
}

/**
 * Keeps manual modifiers, adds newly recommended auto modifiers (unless dismissed),
 * and removes auto modifiers whose recommendation has gone away. Interface
 * toggles (api/mcp) are never touched by the bars.
 */
export function reconcileOptional(
  spec: AppSpec,
  sliders: Sliders,
  current: OptionalMap,
  dismissed: Set<BlockKey>,
): OptionalMap {
  const recs = new Set(recommendedOptional(spec, sliders));
  const next: OptionalMap = {};
  (Object.keys(current) as BlockKey[]).forEach((key) => {
    if (!MODIFIER_KEYS.includes(key) && current[key]) next[key] = current[key];
  });
  MODIFIER_KEYS.forEach((key) => {
    const entry = current[key];
    if (!entry) {
      if (recs.has(key) && !dismissed.has(key)) next[key] = { source: 'auto' };
      return;
    }
    if (entry.source === 'manual' || recs.has(key)) next[key] = entry;
  });
  return next;
}

/* ------------------------------------------------------------------ */
/* Block builders                                                      */
/* ------------------------------------------------------------------ */

interface Ctx {
  spec: AppSpec;
  sliders: Sliders;
  optional: OptionalMap;
  removedCore: Set<BlockKey>;
  core: (key: BlockKey) => boolean;
  opt: (key: BlockKey) => boolean;
  has: (key: BlockKey) => boolean;
  noun: string;
  singularCollection: string;
  storeName: string;
  formName: string;
  handlerName: string;
  ioName: string;
  uiSig: string;
  ioSig: string;
  storeSig: string;
  procSig: string;
  fieldIds: string[];
  fieldTokens: string[];
  ratelimitLimit: number;
  ratelimitBurst: number;
  queueConcurrency: number;
  queueBatch: number;
}

function makeCtx(spec: AppSpec, sliders: Sliders, optional: OptionalMap, removedCore: BlockKey[]): Ctx {
  const removed = new Set(removedCore);
  // The core set is the per-app closure (interfaces for the app's audiences +
  // processor + store), not a fixed list of keys.
  const closure = new Set(computeClosure(spec, optional));
  const core = (key: BlockKey): boolean => closure.has(key) && !removed.has(key);
  const opt = (key: BlockKey): boolean => MODIFIER_KEYS.includes(key) && Boolean(optional[key]);
  const has = (key: BlockKey): boolean => core(key) || opt(key);
  const singularCollection = singular(spec.storage.collection);
  const noun = nounFor(spec.storage.collection);
  const storeName = camel(spec.storage.collection);
  const formName = `${noun}Form`;
  const handlerName = pascal(spec.processing.verb);
  const inboundWords = words(spec.io.inbound);
  const outboundWords = words(spec.io.outbound);
  const ioName = `${pascal(inboundWords[0] ?? 'In')}To${pascal(outboundWords[outboundWords.length - 1] ?? 'Out')}`;
  const fieldIds = spec.fields.map((field) => field.id);
  const fieldTokens = spec.fields.map(
    (field) =>
      `${field.id}:${field.type}${field.required ? '!' : ''}${field.type === 'select' ? `[${field.options?.length ?? 0}]` : ''}`,
  );
  return {
    spec,
    sliders,
    optional,
    removedCore: removed,
    core,
    opt,
    has,
    noun,
    singularCollection,
    storeName,
    formName,
    handlerName,
    ioName,
    uiSig: `ui.${formName}`,
    ioSig: `io.${ioName}`,
    storeSig: `store.${storeName}`,
    procSig: `fn.${handlerName}`,
    fieldIds,
    fieldTokens,
    ratelimitLimit: sliders.security >= 83 ? 6 : 10,
    ratelimitBurst: 5,
    queueConcurrency: 8 + Math.round(sliders.concurrency / 8),
    queueBatch: 10 + Math.round(sliders.performance / 8),
  };
}

/** Every block definition is completed from the one registry in data/blocks.ts. */
function blockDef(
  key: BlockKey,
  fields: Omit<BlockDef, 'id' | 'kind' | 'audience' | 'ports'>,
): BlockDef {
  const meta = BLOCK_BY_KEY[key];
  return {
    id: key,
    kind: meta.kind,
    audience: meta.audience,
    ports: meta.ports,
    ...fields,
  };
}

function uiBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const dirs: string[] = [`layout:${spec.items.length > 3 ? 'dense' : 'comfortable'}`];
  if (high(sliders.speed)) dirs.push('stream:true', 'optimistic:true');
  else if (sliders.speed >= 50) dirs.push('optimistic:true');
  if (high(sliders.performance)) dirs.push(`memo:${spec.items.length}`);
  if (high(sliders.security)) dirs.push('validate:schema');
  if (ctx.opt('search')) dirs.push('filter:instant');

  const tags: string[] = [];
  if (high(sliders.speed)) tags.push('stream');
  if (high(sliders.performance)) tags.push(`memo ${spec.items.length}`);
  if (high(sliders.security)) tags.push('validate');
  if (ctx.opt('search')) tags.push('instant filter');
  if (!tags.length) tags.push('a11y');
  if (spec.fields.some((field) => field.type === 'email')) tags.push('email capture');

  const includes = ['reference'];
  if (spec.processing.priceFromItem) includes.push('total');
  if (ctx.core('io')) includes.push('outbound_preview');

  const lines = [
    `block ${ctx.uiSig} @interface(human) {`,
    '  route    "/"',
    `  hero     ${JSON.stringify(spec.headline)}`,
    `  options  ${spec.itemsLabel.toLowerCase()}(${spec.items.length}) from ${ctx.core('storage') ? ctx.storeSig : 'program spec'}`,
    ...wrapList('  fields   ', '           ', ctx.fieldTokens),
    `  submit   -> ${ctx.core('processing') ? ctx.procSig : 'raw form data'}`,
    `  result   ${spec.output.kind} ${JSON.stringify(spec.successTitle)}`,
    ...wrapString('  body     ', '           ', spec.successBody),
    `  includes ${includes.join(', ')}`,
    tune(dirs),
    '}',
  ];

  return blockDef('ui', {
    name: `${ctx.noun} form`,
    signature: ctx.uiSig,
    role: `Renders ${spec.items.length} ${spec.itemsLabel.toLowerCase()}, a ${spec.fields.length}-field form and the ${spec.output.label.toLowerCase()}.`,
    tags: dedupe(tags).slice(0, 4),
    code: lines.join('\n'),
    optional: false,
  });
}

function ioBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const dirs: string[] = ['validate:payload'];
  if (high(sliders.reliability)) dirs.push('retry:3', 'backoff:expo');
  if (high(sliders.consistency)) dirs.push('idempotent:true');
  if (high(sliders.security)) dirs.push('signed:true');
  if (high(sliders.observability) || ctx.opt('telemetry')) dirs.push('trace:otel');
  if (ctx.opt('ratelimit')) dirs.push(`rate_limit:${ctx.ratelimitLimit}`);
  if (high(sliders.performance)) dirs.push('compress:true');

  const tags: string[] = [];
  if (ctx.opt('queue')) tags.push('queued');
  if (high(sliders.reliability)) tags.push('retry ×3');
  if (high(sliders.consistency)) tags.push('idempotent');
  if (high(sliders.security)) tags.push('signed');
  if (ctx.opt('telemetry')) tags.push('traced');
  if (!tags.length) tags.push('validated');

  const lines = [
    `block ${ctx.ioSig} @interface(message) {`,
    `  in       POST /${spec.storage.collection} from ${ctx.core('ui') ? ctx.uiSig : spec.io.inbound.toLowerCase()}`,
    `  out      email.${spec.output.kind}${ctx.core('ui') ? ` -> ${ctx.uiSig}.result` : ''}`,
    ...wrapList('  carries  ', '           ', ctx.fieldIds),
    `  mode     ${ctx.opt('queue') ? `queue -> queue.${ctx.storeName}Events` : 'direct'}`,
    tune(dirs),
    '}',
  ];

  return blockDef('io', {
    name: `${spec.io.inbound} → ${spec.io.outbound}`,
    signature: ctx.ioSig,
    role: `Takes ${spec.io.inbound.toLowerCase()} and sends ${spec.io.outbound.toLowerCase()}.`,
    tags: dedupe(tags).slice(0, 4),
    code: lines.join('\n'),
    optional: false,
  });
}

function storageBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const engine = high(sliders.consistency) ? 'postgres' : high(sliders.cost) ? 'd1' : 'postgres';
  const engineLabel = engine === 'd1' ? 'SQLite (D1)' : 'Postgres (Neon)';
  const dirs: string[] = [];
  if (high(sliders.consistency)) dirs.push('transactional', 'strong_read', `unique(${ctx.singularCollection}_ref)`);
  if (high(sliders.cost)) dirs.push('scale_to_zero');
  if (high(sliders.reliability)) dirs.push('backup:6h', 'pitr:true');
  if (high(sliders.concurrency) || ctx.opt('queue')) dirs.push('row_lock:true');
  if (ctx.opt('cache')) dirs.push('cache:kv');
  if (high(sliders.performance)) dirs.push('index:created_at');
  if (!dirs.length) dirs.push('wal:true');

  const tags: string[] = [];
  if (high(sliders.consistency)) tags.push('tx', 'strong read');
  if (high(sliders.cost)) tags.push('d1');
  if (high(sliders.concurrency) || ctx.opt('queue')) tags.push('row lock');
  if (ctx.opt('cache')) tags.push('kv cache');
  if (high(sliders.reliability)) tags.push('backup 6h');
  if (high(sliders.performance)) tags.push('indexed');
  if (!tags.length) tags.push('durable');

  const lines = [
    `block ${ctx.storeSig} @store {`,
    `  engine   ${engine}`,
    `  table    ${spec.storage.collection}`,
    ...wrapList('  columns  ', '           ', [...ctx.fieldIds, 'reference', 'created_at']),
    `  seed     ${spec.storage.seedCount} ${spec.storage.label}`,
    `  guard    ${spec.processing.capacityFromItem ? 'remaining >= 0' : 'reference is unique'}`,
    tune(dirs),
    '}',
  ];

  return blockDef('storage', {
    name: `${ctx.noun} store`,
    signature: ctx.storeSig,
    role: `Persists ${spec.storage.collection} in ${engineLabel}; seeded with ${spec.storage.seedCount} ${spec.storage.label}.`,
    tags: dedupe(tags).slice(0, 4),
    code: lines.join('\n'),
    optional: false,
  });
}

function processingBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const dirs: string[] = [];
  if (high(sliders.reliability)) dirs.push('retry:3', 'backoff:expo');
  if (high(sliders.consistency)) dirs.push('idempotency_key', 'tx:true');
  if (high(sliders.concurrency)) dirs.push(`lock:${ctx.singularCollection}`);
  if (high(sliders.performance)) dirs.push(`batch:${maxed(sliders.performance) ? 32 : 16}`);
  if (high(sliders.speed)) dirs.push('edge:true');
  if (high(sliders.cost)) dirs.push('scale_to_zero');
  if (high(sliders.security)) dirs.push('validate:input');
  if (high(sliders.observability) || ctx.opt('telemetry')) dirs.push('trace:otel');
  dirs.push('timeout:5s');

  const tags: string[] = [];
  if (high(sliders.reliability)) tags.push('retry ×3');
  if (high(sliders.consistency)) tags.push('idempotent');
  if (high(sliders.concurrency)) tags.push('lock');
  if (high(sliders.performance)) tags.push('batch');
  if (high(sliders.speed)) tags.push('edge');
  if (high(sliders.security)) tags.push('validate');
  if (high(sliders.observability) || ctx.opt('telemetry')) tags.push('trace');
  if (!tags.length) tags.push('guarded');

  const lines = [
    `block ${ctx.procSig} @logic {`,
    ...wrapList('  input    ', '           ', [`{ ${ctx.fieldIds.join(', ')} }`]),
    `  guard    ${spec.processing.capacityFromItem ? `${ctx.singularCollection}.remaining > 0 else reject("Fully booked")` : 'required_fields_present else reject("Missing details")'}`,
    ...(spec.processing.priceFromItem ? [`  price    ${ctx.singularCollection}.price`] : []),
    ...(spec.processing.capacityFromItem ? [`  capacity ${ctx.singularCollection}.remaining -= 1`] : []),
    `  id       ${JSON.stringify(`${spec.processing.referencePrefix}-`)} + random(4)`,
    `  emit     ${ctx.singularCollection}.created${ctx.core('storage') ? ` -> ${ctx.storeSig}` : ''}${ctx.opt('queue') ? ` -> queue.${ctx.storeName}Events` : ''}`,
    tune(dirs),
    '}',
  ];

  return blockDef('processing', {
    name: `${titleCase(spec.processing.verb)} handler`,
    signature: ctx.procSig,
    role: spec.processing.summary,
    tags: dedupe(tags).slice(0, 4),
    code: lines.join('\n'),
    optional: false,
  });
}

function apiBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const routes = [`GET /${spec.storage.collection}`, `POST /${spec.storage.collection}`, `GET /${spec.storage.collection}/:id`];
  const dirs = ['openapi:true', 'cors:*', 'version:/v1'];
  if (high(sliders.security)) dirs.push('auth:bearer');
  if (ctx.has('ratelimit')) dirs.push(`rate_limit:${ctx.ratelimitLimit}`);
  if (high(sliders.speed)) dirs.push('edge:true');
  const tags = ['REST', '/api', 'OpenAPI'];
  if (high(sliders.security) || ctx.has('ratelimit')) tags.push('bearer');
  const lines = [
    `block api.${ctx.noun}Api @interface(program) {`,
    `  base      /api/v1`,
    ...wrapList('  routes    ', '            ', routes),
    `  auth      ${high(sliders.security) || ctx.has('ratelimit') ? 'bearer + rate_limit' : 'public + schema validation'}`,
    ...wrapList('  schema    ', '            ', [`{ ${ctx.fieldIds.join(', ')} }`]),
    tune(dirs),
    '}',
  ];
  return blockDef('api', {
    name: `${ctx.noun} API`,
    signature: `api.${ctx.noun}Api`,
    role: `Accepts requests and returns responses on ${routes.length} REST routes over ${spec.storage.collection} with an OpenAPI schema.`,
    tags,
    code: lines.join('\n'),
    optional: true,
  });
}

function mcpBlock(ctx: Ctx): BlockDef {
  const { spec, sliders } = ctx;
  const tools = [`list_${spec.storage.collection}`, `create_${ctx.singularCollection}`, 'get_availability'];
  const dirs = ['protocol:2025-06-18', 'transport:http+sse'];
  if (high(sliders.security)) dirs.push('auth:bearer');
  if (ctx.has('telemetry')) dirs.push('trace:otel');
  const tags = ['MCP', 'tools', 'SSE'];
  if (high(sliders.security)) tags.push('bearer');
  const lines = [
    `block mcp.${ctx.noun}Server @interface(agent) {`,
    `  transport http + sse`,
    ...wrapList('  tools     ', '            ', tools),
    `  resources ${ctx.singularCollection}://item`,
    `  prompts   ${ctx.singularCollection}_assist`,
    tune(dirs),
    '}',
  ];
  return blockDef('mcp', {
    name: `${ctx.noun} MCP server`,
    signature: `mcp.${ctx.noun}Server`,
    role: `Accepts agent tool calls and returns results via ${tools.length} MCP tools so agents can read and ${spec.processing.verb} ${spec.storage.collection} directly.`,
    tags,
    code: lines.join('\n'),
    optional: true,
  });
}

/* ------------------------------------------------------------------ */
/* Optional (booster) blocks                                           */
/* ------------------------------------------------------------------ */

function cacheBlock(ctx: Ctx): BlockDef {
  const ttl = cacheTtl(ctx.sliders);
  const slug = ctx.spec.itemsLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const tags = [`cache ${ttl}`, 'edge', 'swr'];
  if (high(ctx.sliders.consistency)) tags.push('15s cap');
  const lines = [
    `block cache.${ctx.storeName} @booster {`,
    `  key      "GET /${slug}"`,
    `  ttl      ${ttl}`,
    '  store    kv.edge',
    '  policy   cache-aside, stale-while-revalidate',
    `  purge    on ${ctx.singularCollection}.created`,
    tune(['stampede_guard:true', 'vary_by:revision', ...(high(ctx.sliders.consistency) ? ['bypass:availability'] : [])]),
    '}',
  ];
  return blockDef('cache', {
    name: 'Edge cache',
    signature: `cache.${ctx.storeName}`,
    role: `Serves ${ctx.spec.itemsLabel.toLowerCase()} from the nearest edge and purges on every write.`,
    tags: tags.slice(0, 4),
    code: lines.join('\n'),
    optional: true,
  });
}

function queueBlock(ctx: Ctx): BlockDef {
  const consumers = [ctx.core('storage') ? ctx.storeSig : null, ctx.core('io') ? ctx.ioSig : null].filter(Boolean);
  const lines = [
    `block queue.${ctx.storeName}Events @booster {`,
    `  topic    ${ctx.singularCollection}.created`,
    `  consumer ${consumers.length ? consumers.join(', ') : 'audit.log'}`,
    '  retries  3, exponential backoff',
    `  dead     dlq.${ctx.storeName}Events`,
    tune([`batch:${ctx.queueBatch}`, `concurrency:${ctx.queueConcurrency}`, 'idempotent:true']),
    '}',
  ];
  return blockDef('queue', {
    name: 'Write queue',
    signature: `queue.${ctx.storeName}Events`,
    role: 'Buffers writes and outbound messages, then retries them without blocking the form.',
    tags: ['queue', 'retry ×3', 'DLQ', `batch ${ctx.queueBatch}`],
    code: lines.join('\n'),
    optional: true,
  });
}

function realtimeBlock(ctx: Ctx): BlockDef {
  const lines = [
    `block live.${ctx.storeName}Activity @booster {`,
    `  channel  "${ctx.spec.storage.collection}:live"`,
    `  events   ${ctx.singularCollection}.created, ${ctx.singularCollection}.held`,
    '  clients  websocket, sse-fallback',
    tune(['heartbeat:25s', 'fanout:room']),
    '}',
  ];
  return blockDef('realtime', {
    name: 'Live activity',
    signature: `live.${ctx.storeName}Activity`,
    role: 'Pushes holds and submissions to every open preview as they happen.',
    tags: ['live', 'websocket', 'SSE'],
    code: lines.join('\n'),
    optional: true,
  });
}

function authBlock(ctx: Ctx): BlockDef {
  const lines = [
    'block auth.emailGate @booster {',
    `  gate     before ${ctx.uiSig}`,
    '  method   email_otp + signed_session',
    '  ttl      30m',
    `  protect  submit${ctx.core('storage') ? ', store.read' : ''}`,
    tune(['rotate_keys:true', 'same_site:strict']),
    '}',
  ];
  return blockDef('auth', {
    name: 'Email gate',
    signature: 'auth.emailGate',
    role: 'Adds a light email sign-in before anyone can submit or read the store.',
    tags: ['signed session', 'email OTP', '30m'],
    code: lines.join('\n'),
    optional: true,
  });
}

function searchBlock(ctx: Ctx): BlockDef {
  const lines = [
    'block ui.SearchFilter @booster {',
    `  binds    ${ctx.spec.itemsLabel.toLowerCase()} -> list`,
    '  match    title, subtitle, meta',
    '  index    in-memory',
    tune(['debounce:80ms', 'highlight:true']),
    '}',
  ];
  return blockDef('search', {
    name: 'Instant search',
    signature: 'ui.SearchFilter',
    role: `Filters ${ctx.spec.itemsLabel.toLowerCase()} by title, subtitle and meta as the visitor types.`,
    tags: ['instant filter', '80ms', 'highlight'],
    code: lines.join('\n'),
    optional: true,
  });
}

function ratelimitBlock(ctx: Ctx): BlockDef {
  const lines = [
    'block edge.RateLimit @booster {',
    `  scope    POST /${ctx.spec.storage.collection}`,
    `  limit    ${ctx.ratelimitLimit} requests / minute / ip`,
    `  burst    ${ctx.ratelimitBurst}`,
    '  action   429 + retry-after',
    tune(['turnstile_on_abuse:true']),
    '}',
  ];
  return blockDef('ratelimit', {
    name: 'Rate limiter',
    signature: 'edge.RateLimit',
    role: 'Caps submissions per visitor and turns away bursts before they reach the handler.',
    tags: [`${ctx.ratelimitLimit}/min`, '429', 'Turnstile'],
    code: lines.join('\n'),
    optional: true,
  });
}

function telemetryBlock(ctx: Ctx): BlockDef {
  const latency = latencyTarget(ctx.sliders, ctx.optional);
  const sample = ctx.sliders.observability >= 83 ? '100%' : '10%';
  const lines = [
    'block obs.Traces @booster {',
    '  traces   ui -> fn -> store -> out',
    `  metrics  p50, p95, error_rate, ${ctx.singularCollection}_created`,
    '  logs     structured json, pii scrubbed',
    `  sample   ${sample}`,
    tune(['otel:true', `alert:p95 > ${latency}ms`]),
    '}',
  ];
  return blockDef('telemetry', {
    name: 'Trace & metrics',
    signature: 'obs.Traces',
    role: 'Wraps every request in a trace and alerts when latency or errors drift.',
    tags: ['OTel', `p95 ${latency}ms`, 'PII scrubbed'],
    code: lines.join('\n'),
    optional: true,
  });
}

const MODIFIER_BUILDERS: Record<string, (ctx: Ctx) => BlockDef> = {
  cache: cacheBlock,
  queue: queueBlock,
  realtime: realtimeBlock,
  auth: authBlock,
  search: searchBlock,
  ratelimit: ratelimitBlock,
  telemetry: telemetryBlock,
};

const CLOSURE_BUILDERS: Record<string, (ctx: Ctx) => BlockDef> = {
  ui: uiBlock,
  io: ioBlock,
  api: apiBlock,
  mcp: mcpBlock,
  processing: processingBlock,
  storage: storageBlock,
};

/** Apply developer overrides (functionality, label, placement, ports) to a block. */
function applyOverride(block: BlockDef, override?: BlockOverride): BlockDef {
  if (!override) return block;
  const runtime = override.runtime ?? block.runtime;
  const hosting = override.hosting ?? block.hosting;
  return {
    ...block,
    name: override.label ?? block.name,
    role: override.role ?? block.role,
    lane: override.lane ?? block.lane,
    ports: override.ports ?? block.ports,
    runtime,
    hosting,
    runtimeSource: override.runtime || override.hosting ? 'developer' : (override.runtimeSource ?? block.runtimeSource),
    owns: override.owns ?? block.owns,
    rules: override.rules ?? block.rules,
  };
}

/** Developer-authored block: minimal valid block definition generated from the Co-op. */
function customBlockDef(custom: CustomBlock, sliders: Sliders, optional: OptionalMap): BlockDef {
  const prefix =
    custom.kind === 'interface'
      ? 'if'
      : custom.kind === 'processor'
        ? 'fn'
        : custom.kind === 'store'
          ? 'store'
          : custom.kind === 'dependency'
            ? 'pkg'
            : 'mod';
  const signature = `${prefix}.${camel(custom.label) || camel(custom.id) || custom.id}`;
  const ports = custom.ports.length
    ? custom.ports.map((port) => `${port.direction} ${port.name}:${port.type}${port.protocol ? ` @${port.protocol}` : ''}`)
    : ['none'];
  const recommended = recommendedRuntime(custom.kind, sliders, optional);
  const developerRuntime = Boolean(custom.runtime || custom.hosting);
  const runtimeSource = custom.runtimeSource ?? (developerRuntime ? 'developer' : 'recommended');
  // Recommended blocks follow the Tuning bench; developer blocks keep what was chosen.
  const runtime = runtimeSource === 'recommended' ? recommended.runtime || custom.runtime : custom.runtime ?? recommended.runtime;
  const hosting = runtimeSource === 'recommended' ? recommended.hosting || custom.hosting : custom.hosting ?? recommended.hosting;
  const lines = [
    `block ${signature} @${custom.kind}${custom.kind === 'interface' ? `(${custom.audience ?? 'program'})` : ''} {`,
    `  role     ${JSON.stringify(custom.role || custom.label)}`,
    ...(custom.parent ? [`  parent   ${custom.parent}`] : []),
    ...(runtime || hosting
      ? [`  runtime  ${[runtime, hosting].filter(Boolean).join(' · ')}${runtimeSource === 'recommended' ? '  (recommended)' : ''}`]
      : []),
    ...(custom.owns?.length ? wrapList('  owns     ', '           ', custom.owns) : []),
    ...(custom.rules?.length ? wrapList('  rules    ', '           ', custom.rules) : []),
    ...(custom.appliesTo?.length ? [`  applies  ${custom.appliesTo.join(' · ')}`] : []),
    ...wrapList('  ports    ', '           ', ports),
    ...(custom.contracts ?? []).flatMap((contract) => [
      `  contract ${JSON.stringify(contract.name)} {`,
      ...(contract.input ? [`    in     ${JSON.stringify(contract.input)}`] : []),
      ...(contract.output ? [`    out    ${JSON.stringify(contract.output)}`] : []),
      ...(contract.behavior ? [`    expect ${JSON.stringify(contract.behavior)}`] : []),
      '  }',
    ]),
    '  source   developer',
    '}',
  ];
  return {
    id: custom.id,
    kind: custom.kind,
    name: custom.label,
    signature,
    role: custom.role || custom.label,
    tags: ['custom', custom.kind, ...(custom.parent ? ['child'] : [])],
    code: lines.join('\n'),
    optional: true,
    audience: custom.audience,
    ports: custom.ports,
    lane: custom.lane,
    custom: true,
    runtime,
    hosting,
    runtimeSource,
    recommendedRuntime: recommended.runtime,
    recommendedHosting: recommended.hosting,
    owns: custom.owns,
    rules: custom.rules,
    parent: custom.parent,
    appliesTo: custom.appliesTo,
    contracts: custom.contracts,
  };
}

/** Attach App Model detail to the matching blocks + emit it in the blueprint block source. */
function attachModel(block: BlockDef, model: AppModel): BlockDef {
  const next: BlockDef = { ...block };
  const extra: string[] = [];
  if (block.kind === 'store' && model.entities.length) {
    next.entities = model.entities;
    extra.push('  entities {');
    model.entities.forEach((entity) => {
      const fields = entity.fields
        .map((field) => `${field.id}:${field.type}${field.relation ? `->${field.relation.entity}` : ''}${field.required ? '!' : ''}`)
        .join(', ');
      extra.push(`    ${entity.id} { ${fields} }`);
    });
    extra.push('  }');
  }
  if (block.kind === 'processor' && model.flows.length) {
    next.flows = model.flows;
    if (model.integrations.length) next.integrations = model.integrations;
    extra.push('  flows {');
    model.flows.forEach((flow) => {
      extra.push(`    flow ${flow.id}  // ${flow.label}`);
      flow.steps.forEach((step) => {
        const detail = [step.entity, step.field, step.target, step.when ? `when ${step.when}` : '']
          .filter(Boolean)
          .join(' ');
        extra.push(`      ${step.op}${detail ? ` ${detail}` : ''}`);
      });
    });
    extra.push('  }');
  }
  if (block.kind === 'interface' && block.audience === 'human' && model.views.length) {
    next.views = model.views;
    extra.push('  views {');
    model.views.forEach((view) => {
      const parts = [view.entity ? `on ${view.entity}` : '', view.roles?.length ? `roles ${view.roles.join(',')}` : '', view.actions?.length ? `actions ${view.actions.join(',')}` : '']
        .filter(Boolean)
        .join(' · ');
      extra.push(`    ${view.kind} ${view.id}  // ${view.label}${parts ? ` · ${parts}` : ''}`);
    });
    extra.push('  }');
  }
  if ((block.id === 'auth' || (block.kind === 'modifier' && /auth/i.test(block.name))) && model.roles.length) {
    next.roles = model.roles;
    extra.push('  roles {');
    model.roles.forEach((role) => {
      extra.push(`    ${role.id}  // ${role.name} · views ${(role.views ?? []).join(',') || '—'} · actions ${(role.actions ?? []).join(',') || '—'}`);
    });
    extra.push('  }');
  }
  if ((block.id === 'queue' || (block.kind === 'modifier' && /queue/i.test(block.name))) && model.jobs.length) {
    next.jobs = model.jobs;
    extra.push('  jobs {');
    model.jobs.forEach((job) => {
      extra.push(`    ${job.id}  // ${job.trigger}${job.schedule ? ` ${job.schedule}` : ''}${job.event ? ` ${job.event}` : ''} → ${job.flow}`);
    });
    extra.push('  }');
  }
  if (extra.length) {
    const closing = block.code.lastIndexOf('}');
    next.code = closing >= 0 ? `${block.code.slice(0, closing)}${extra.join('\n')}\n${block.code.slice(closing)}` : `${block.code}\n${extra.join('\n')}`;
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Program compilation                                                 */
/* ------------------------------------------------------------------ */

export function compileProgram(
  spec: AppSpec,
  idea: string,
  sliders: Sliders,
  optional: OptionalMap,
  removedCore: BlockKey[],
  revision: number,
  compiledAt: number = Date.now(),
  customBlocks: CustomBlock[] = [],
  blockOverrides: Record<string, BlockOverride> = {},
  connections: BlockConnection[] = [],
  constraints: string[] = [],
  model?: AppModel,
): CompiledProgram {
  const ctx = makeCtx(spec, sliders, optional, removedCore);
  const blocks: BlockDef[] = [];
  computeClosure(spec, optional).forEach((key) => {
    if (!ctx.removedCore.has(key)) blocks.push(applyOverride(CLOSURE_BUILDERS[key](ctx), blockOverrides[key]));
  });
  MODIFIER_KEYS.forEach((key) => {
    if (ctx.optional[key]) blocks.push(applyOverride(MODIFIER_BUILDERS[key](ctx), blockOverrides[key]));
  });
  customBlocks.forEach((custom) => {
    if (!ctx.removedCore.has(custom.id)) {
      blocks.push(applyOverride(customBlockDef(custom, sliders, optional), blockOverrides[custom.id]));
    }
  });

  const effectiveModel = resolveModel(model, spec);
  const modeledBlocks = blocks.map((block) => attachModel(block, effectiveModel));
  const runtimeFacts = resolveRuntimeFacts(modeledBlocks, optional);
  const target = targetForFacts(runtimeFacts, sliders, optional);
  const header: CodeLine[] = [
    { text: `// taraskit.tsr · compiled ${clock(compiledAt)}` },
    { text: `// target  ${target}` },
    {
      text: `// tuning  perf ${sliders.performance} · speed ${sliders.speed} · rel ${sliders.reliability} · conc ${sliders.concurrency}`,
    },
    {
      text: `//         cost ${sliders.cost} · sec ${sliders.security} · obs ${sliders.observability} · cons ${sliders.consistency}`,
    },
    { text: '' },
    { text: `program ${JSON.stringify(`${spec.title} — ${spec.output.label}`)} {` },
    { text: '' },
  ];

  const lines: CodeLine[] = [...header];
  modeledBlocks.forEach((block, index) => {
    block.code.split('\n').forEach((text) => lines.push({ text, blockId: block.id }));
    if (index < modeledBlocks.length - 1) lines.push({ text: '' });
  });
  if (connections.length) {
    lines.push({ text: '' }, { text: '  connections {' });
    connections.forEach((connection) => {
      const wire = connection.protocol ? `  // ${connection.protocol}` : '';
      lines.push({ text: `    ${connection.from} -> ${connection.to}${wire}` });
    });
    lines.push({ text: '  }' });
  }
  if (constraints.length) {
    lines.push({ text: '' }, { text: '  constraints {' });
    constraints.forEach((constraint) => lines.push({ text: `    ${JSON.stringify(constraint)}` }));
    lines.push({ text: '  }' });
  }
  lines.push({ text: '' }, { text: '}' });

  const code = lines.map((line) => line.text).join('\n');
  const strategy = buildStrategy(spec, idea, sliders, optional, modeledBlocks.length, runtimeFacts);

  return {
    blocks: modeledBlocks,
    code,
    lines,
    strategy,
    target,
    revision,
    compiledAt,
    connections,
    constraints,
    model: effectiveModel,
  };
}
