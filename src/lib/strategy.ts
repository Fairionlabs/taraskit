import { SLIDERS } from '../data/config';
import type { AppSpec, BlockKey, BlockKind, OptionalMap, Sliders, Strategy, StrategyDecision } from '../types';

export const high = (value: number): boolean => value >= 66;
export const maxed = (value: number): boolean => value >= 83;
export const low = (value: number): boolean => value <= 33;

export type ArchitectureKind = 'micro' | 'sidecar' | 'edge' | 'cons' | 'cost' | 'perf' | 'mono';

/** The deployment pattern selected by the tuning bars. */
export function architectureKind(sliders: Sliders, optional: OptionalMap): ArchitectureKind {
  const has = (key: BlockKey): boolean => Boolean(optional[key]);
  if (sliders.concurrency >= 72 || has('queue')) return 'micro';
  const policyHeavy = high(sliders.security) || has('auth') || has('ratelimit');
  const observeHeavy = high(sliders.observability) || has('telemetry');
  if (policyHeavy && observeHeavy) return 'sidecar';
  if (high(sliders.speed)) return 'edge';
  if (high(sliders.consistency) && high(sliders.reliability)) return 'cons';
  if (high(sliders.cost)) return 'cost';
  if (high(sliders.performance)) return 'perf';
  return 'mono';
}

export function cacheTtl(sliders: Sliders): string {
  if (high(sliders.consistency)) return '15s';
  if (maxed(sliders.speed)) return '120s';
  return '60s';
}

export function targetFor(sliders: Sliders, optional: OptionalMap): string {
  const kind = architectureKind(sliders, optional);
  const compute =
    kind === 'micro'
      ? 'microservices'
      : kind === 'sidecar'
        ? 'sidecar-service'
        : kind === 'edge'
          ? 'edge-worker'
          : kind === 'perf'
            ? 'worker+pool'
            : kind === 'cost'
              ? 'serverless-monolith'
              : 'worker';
  const data =
    kind === 'micro' && high(sliders.consistency)
      ? 'postgres-sharded'
      : kind === 'micro'
        ? 'postgres-partitioned'
        : high(sliders.performance)
          ? 'postgres-partitioned'
          : high(sliders.consistency)
            ? 'postgres-strong'
            : high(sliders.cost)
              ? 'd1'
              : 'postgres';
  const extras: string[] = [];
  if (optional.cache) extras.push('kv');
  if (optional.queue) extras.push('queues');
  if (optional.realtime) extras.push('durable-objects');
  if (high(sliders.observability) || optional.telemetry) extras.push('otel');
  return [compute, data, ...extras].join(' · ');
}

/** Runtime facts resolved from system blocks — the single source of truth for target/strategy/config. */
export interface ResolvedRuntime {
  system: boolean;
  storeRuntime?: string;
  storeHosting?: string;
  storeKind?: 'd1' | 'postgres' | 'other';
  storeId?: string;
  processorRuntime?: string;
  processorHosting?: string;
  interfaceRuntime?: string;
  interfaceHosting?: string;
  queue: boolean;
  cache: boolean;
  jobs: boolean;
  telemetry: boolean;
  auth: boolean;
  modifiers: string[];
}

export function resolveRuntimeFacts(
  blocks: Array<{
    id?: string;
    kind: BlockKind;
    name?: string;
    runtime?: string;
    hosting?: string;
    custom?: boolean;
    jobs?: unknown[];
    appliesTo?: string[];
    parent?: string;
    owns?: string[];
    rules?: string[];
    contracts?: unknown[];
  }>,
  optional?: OptionalMap,
): ResolvedRuntime {
  const custom = blocks.filter((block) => block.custom);
  const systemBlocks = custom.filter(
    (block) =>
      block.kind === 'interface' ||
      block.kind === 'processor' ||
      block.kind === 'store' ||
      block.kind === 'dependency' ||
      Boolean(block.owns?.length || block.rules?.length || block.appliesTo?.length || block.parent || block.contracts?.length),
  );
  const system = systemBlocks.length > 0;
  const store = custom.find((block) => block.kind === 'store' && Boolean(block.runtime || block.hosting));
  const processor =
    custom.find((block) => block.kind === 'processor' && !block.parent) ?? custom.find((block) => block.kind === 'processor');
  const iface = custom.find((block) => block.kind === 'interface');
  const storeText = `${store?.runtime ?? ''} ${store?.hosting ?? ''}`.toLowerCase();
  const storeKind = store
    ? storeText.includes('d1') || storeText.includes('sqlite')
      ? 'd1'
      : storeText.includes('postgres') || storeText.includes('external')
        ? 'postgres'
        : 'other'
    : undefined;
  const hasModifier = (pattern: RegExp) =>
    blocks.some((block) => block.kind === 'modifier' && pattern.test(`${block.id ?? ''} ${block.name ?? ''}`));
  const jobs = blocks.some((block) => Array.isArray(block.jobs) && block.jobs.length > 0);
  const queue =
    Boolean(optional?.queue) || hasModifier(/queue/i) || /queue/i.test(processor?.hosting ?? '') || jobs;
  const cache = Boolean(optional?.cache) || hasModifier(/cache/i);
  const telemetry = Boolean(optional?.telemetry) || hasModifier(/telemetry|observ/i);
  const auth = Boolean(optional?.auth) || hasModifier(/auth/i);
  const modifiers = blocks
    .filter((block) => block.kind === 'modifier' && block.custom)
    .map((block) => String(block.id ?? block.name ?? 'modifier'));
  return {
    system,
    storeRuntime: store?.runtime,
    storeHosting: store?.hosting,
    storeKind,
    storeId: store?.id,
    processorRuntime: processor?.runtime,
    processorHosting: processor?.hosting,
    interfaceRuntime: iface?.runtime,
    interfaceHosting: iface?.hosting,
    queue,
    cache,
    jobs,
    telemetry,
    auth,
    modifiers,
  };
}

/** Target string derived from resolved system blocks (legacy tuning heuristic only for simple apps). */
export function targetForFacts(facts: ResolvedRuntime, sliders: Sliders, optional: OptionalMap): string {
  const legacy = targetFor(sliders, optional);
  if (!facts.system) return legacy;
  const legacyParts = legacy.split(' · ');
  const procHost = (facts.processorHosting ?? '').toLowerCase();
  let compute = 'workers';
  if (procHost.includes('container')) compute = 'containers';
  else if (!facts.processorRuntime && facts.interfaceRuntime && /static|html/i.test(facts.interfaceRuntime)) compute = 'static';
  let data = legacyParts[1] ?? 'postgres';
  if (facts.storeKind === 'd1') data = 'd1';
  else if (facts.storeKind === 'postgres') data = 'postgres';
  else if (facts.storeKind === 'other') data = 'custom-store';
  const extras: string[] = [];
  if (facts.cache) extras.push('kv');
  if (facts.queue) extras.push('queues');
  if (procHost.includes('durable')) extras.push('durable-objects');
  if (facts.telemetry) extras.push('otel');
  return [compute, data, ...extras].join(' · ');
}

/**
 * Recommended runtime + hosting for a system block, derived from the Tuning bench
 * bars and enabled modifiers. Developer-specified runtimes always win; this is the
 * default the strategy proposes (and that changes when the bars move).
 */
export function recommendedRuntime(
  kind: BlockKind,
  sliders: Sliders,
  optional: OptionalMap,
): { runtime: string; hosting: string } {
  switch (kind) {
    case 'interface': {
      if (high(sliders.cost)) return { runtime: 'Static HTML', hosting: 'Cloudflare Pages' };
      return { runtime: 'React', hosting: 'Cloudflare Pages' };
    }
    case 'processor': {
      if (high(sliders.consistency) && high(sliders.reliability)) {
        return { runtime: 'Node.js', hosting: 'Cloudflare Containers' };
      }
      if (high(sliders.concurrency) || optional.queue) {
        return { runtime: 'Node.js', hosting: 'Cloudflare Workers + Queues' };
      }
      return { runtime: 'Node.js', hosting: 'Cloudflare Workers' };
    }
    case 'store': {
      // Complex apps target Cloudflare Workers + D1 by default; only high consistency
      // or security bars recommend an external Postgres provider.
      if (high(sliders.consistency) || high(sliders.security)) {
        return { runtime: 'PostgreSQL', hosting: 'External provider' };
      }
      return { runtime: 'SQLite', hosting: 'Cloudflare D1' };
    }
    case 'dependency':
      return { runtime: 'TypeScript', hosting: 'npm library' };
    case 'modifier':
    default:
      return { runtime: '', hosting: '' };
  }
}

/** Environment keys implied by a block's resolved runtime/hosting (shown in the inspector). */
export function runtimeConfigKeys(block: { kind: BlockKind; runtime?: string; hosting?: string }): string[] {
  const hosting = (block.hosting ?? '').toLowerCase();
  const runtime = (block.runtime ?? '').toLowerCase();
  if (block.kind === 'store') {
    if (hosting.includes('d1') || runtime.includes('sqlite')) return ['D1_DATABASE_ID'];
    if (hosting.includes('external') || runtime.includes('postgres')) return ['DATABASE_URL'];
    return ['DATABASE_URL'];
  }
  if (block.kind === 'processor') {
    if (hosting.includes('containers')) return ['SERVICE_URL', 'SERVICE_TOKEN'];
    if (hosting.includes('workers')) return ['WORKER_ENV', 'SERVICE_TOKEN'];
    return ['SERVICE_TOKEN'];
  }
  if (block.kind === 'interface') {
    if (hosting.includes('pages') || runtime.includes('react')) return ['PUBLIC_API_URL'];
    return [];
  }
  return [];
}

export function latencyTarget(sliders: Sliders, optional: OptionalMap): number {
  const raw =
    340 -
    sliders.speed * 3.1 +
    (high(sliders.consistency) ? 15 : 0) -
    (optional.cache ? 25 : 0) -
    (high(sliders.performance) ? 10 : 0) +
    (architectureKind(sliders, optional) === 'sidecar' ? 6 : 0);
  return Math.round(Math.max(45, Math.min(480, raw)));
}

function trimFit(idea: string): string {
  const clean = idea.replace(/\s+/g, ' ').trim();
  if (clean.length <= 124) return clean;
  const cut = clean.slice(0, 121);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > 80 ? space : 121).replace(/[,.;:—–-]+$/, '')}…`;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function buildStrategy(
  spec: AppSpec,
  idea: string,
  sliders: Sliders,
  optional: OptionalMap,
  blockCount: number,
  facts?: ResolvedRuntime,
): Strategy {
  const has = (key: BlockKey): boolean => Boolean(optional[key]);
  const perf = sliders.performance;
  const speed = sliders.speed;
  const rel = sliders.reliability;
  const conc = sliders.concurrency;
  const cost = sliders.cost;
  const sec = sliders.security;
  const obs = sliders.observability;
  const cons = sliders.consistency;
  const kind = architectureKind(sliders, optional);

  /* ---------------- Strategy name + summary ---------------- */

  let name = 'Modular monolith, tuned for growth';
  if (kind === 'micro') name = 'Event-driven modular service';
  else if (kind === 'sidecar') name = 'Sidecar-fronted service';
  else if (kind === 'edge') name = high(cons) ? 'Edge-first serverless with strong writes' : 'Edge-first serverless';
  else if (kind === 'cons') name = 'Transactional modular monolith';
  else if (kind === 'cost') name = 'Lean serverless monolith';
  else if (kind === 'perf') name = 'Throughput-tuned modular monolith';

  const ranked = SLIDERS.map((s) => ({ label: s.label.toLowerCase(), value: sliders[s.key] })).sort((a, b) => b.value - a.value);
  const topTwo = joinList(ranked.slice(0, 2).map((s) => s.label));
  const boosterNames: string[] = [];
  if (has('cache')) boosterNames.push('edge caching');
  if (has('queue')) boosterNames.push('a write queue');
  if (has('realtime')) boosterNames.push('live channels');
  if (has('auth')) boosterNames.push('an email gate');
  if (has('search')) boosterNames.push('instant search');
  if (has('ratelimit')) boosterNames.push('rate limiting');
  if (has('telemetry')) boosterNames.push('OpenTelemetry traces');
  const boosts = boosterNames.length ? `, with ${joinList(boosterNames)} doing the heavy lifting` : '';
  const summary = `Built from your brief, ${spec.title} runs as a ${name.toLowerCase()}. The generated code leans hardest on ${topTwo}${boosts}, so a submission moves from ${spec.io.inbound.toLowerCase()} to ${spec.output.label.toLowerCase()} without leaving the program.`;

  /* ---------------- SLOs + cost ---------------- */

  const latencyMs = latencyTarget(sliders, optional);
  const availability = (99.5 + rel * 0.0048).toFixed(2);
  const throughput = Math.round((30 + perf * 14 + conc * 9 + (has('queue') ? 250 : 0)) / 10) * 10;
  const recovery = `RPO ${high(cons) ? '0' : high(cost) ? '15 min' : '5 min'} · RTO ${high(rel) ? '15 min' : rel >= 40 ? '30 min' : '1 hr'}`;

  const monthlyBase =
    18 +
    perf * 0.22 +
    conc * 0.2 +
    rel * 0.14 +
    obs * 0.09 +
    speed * 0.05 +
    (has('queue') ? 9 : 0) +
    (has('realtime') ? 12 : 0) +
    (has('auth') ? 6 : 0) +
    (high(cons) ? 18 : 0) -
    (high(cost) ? 12 : 0);
  const monthlyCenter = Math.max(9, Math.round(monthlyBase / 5) * 5);
  const costRange = `$${Math.round(monthlyCenter * 0.85)}–${Math.round(monthlyCenter * 1.15)}/mo`;

  /* ---------------- Decision 1: deployment architecture ---------------- */

  let archValue = 'Modular monolith';
  let archDetail = 'One Worker bundle with the core blocks in a single deployable. Clear block seams let any part be extracted later.';
  let archReason = 'No single lever is high enough yet to justify distributed complexity. Raise Concurrency or add the Queue block to unlock microservices, or raise Security + Observability together for a sidecar.';
  if (kind === 'micro') {
    archValue = 'Event-driven microservices';
    archDetail = 'Intake, queue workers and delivery deploy separately around Cloudflare Queues; Durable Objects own per-item locks and the outbound email is sent by a worker.';
    archReason = 'Chosen because Concurrency is high or a queue is present: spikes wait in the queue and workers scale on depth, where a monolith would serialize writes on one database.';
  } else if (kind === 'sidecar') {
    archValue = 'Sidecar-fronted service';
    archDetail = 'Auth, rate limiting and OpenTelemetry run in a sidecar in front of the program, so the business blocks stay free of policy code.';
    archReason = 'Chosen because both security and observability are high: the sidecar centralises policy and tracing without splitting the codebase into services.';
  } else if (kind === 'edge') {
    archValue = 'Edge-first serverless';
    archDetail = 'One Worker bundle at the edge, static assets on the CDN, and read-only fragments cached close to visitors. No long-running services.';
    archReason = 'Chosen for high Speed: a microservice fleet would add network hops, and a sidecar is unnecessary while security and observability stay below the sidecar threshold.';
  } else if (kind === 'cons') {
    archValue = 'Modular monolith, strong primary';
    archDetail = 'One deployable with explicit blocks and a single strongly consistent Postgres primary. Modules can be extracted later if write volume demands it.';
    archReason = 'Chosen for high Consistency + Reliability: transactions and a unique reference are simpler and safer than distributed sagas.';
  } else if (kind === 'cost') {
    archValue = 'Serverless monolith';
    archDetail = 'One Worker with SQLite (D1), scaling to zero between submissions. No cache tier, queue or extra services unless traffic asks for them.';
    archReason = 'Chosen for high Cost efficiency: fewer moving parts and no idle spend beat any distributed architecture at this volume.';
  } else if (kind === 'perf') {
    archValue = 'Modular monolith + worker pool';
    archDetail = 'One deployable with a worker pool for heavy work and batched writes behind the handler. Still one release unit.';
    archReason = 'Chosen for high Performance: batching inside one deployable beats splitting services before traffic justifies the network overhead.';
  }
  const architecture: StrategyDecision = {
    key: 'architecture',
    label: 'Architecture',
    value: archValue,
    detail: archDetail,
    reason: archReason,
  };

  /* ---------------- Decision 2: data storage, partitioning, sharding ---------------- */

  let dataValue = 'Single Postgres, partition later';
  let dataDetail = `One serverless Postgres primary. No sharding yet; ${spec.storage.collection} will be range-partitioned by month once it passes 10M rows.`;
  let dataReason = 'No scaling lever is high enough to justify sharding yet: keep one primary, index reference, and watch table size.';
  let dataShort = 'Postgres';
  if (kind === 'micro' && high(cons)) {
    dataValue = 'Sharded by item key';
    dataDetail = `The ${spec.storage.collection} table is hash-partitioned across 4 shards on item_id; each shard keeps its own unique reference index. Durable Objects serialize writes for the same item.`;
    dataReason = 'High Concurrency + high Consistency: per-item sharding removes cross-shard locks while keeping every item’s writes serializable.';
    dataShort = 'Postgres · 4 shards';
  } else if (kind === 'micro' || high(perf)) {
    dataValue = 'Time-partitioned + read replica';
    dataDetail = `The ${spec.storage.collection} table is range-partitioned by month (created_at). The hot current-month partition takes writes from the worker pool while a read replica serves ${spec.itemsLabel.toLowerCase()} reads. Partitions older than 90 days move to R2.`;
    dataReason = 'High throughput without a strong-consistency requirement: monthly partitions keep the hot index small, and the replica moves reads off the write path.';
    dataShort = 'Postgres · monthly parts';
  } else if (high(cons)) {
    dataValue = 'Single primary, no sharding';
    dataDetail = `One Postgres primary with transactions and a unique index on reference. No sharding yet — add read replicas around 5k writes/s, then shard by item_id.`;
    dataReason = 'High Consistency: a single primary keeps transactions and unique constraints simple until write volume actually demands more.';
    dataShort = 'Postgres · strong primary';
  } else if (high(cost)) {
    dataValue = 'Single D1 database, no sharding';
    dataDetail = `One SQLite (D1) database; ${spec.storage.collection} records older than 90 days are archived to R2. No sharding — the single writer is enough at this volume.`;
    dataReason = 'High Cost efficiency: one small database with archive-to-R2 beats any partitioning or sharding overhead.';
    dataShort = 'SQLite (D1)';
  }
  const dataPlan: StrategyDecision = {
    key: 'data',
    label: 'Data & scaling',
    value: dataValue,
    detail: dataDetail,
    reason: dataReason,
  };

  /* ---------------- Decision 3: logging, monitoring, telemetry ---------------- */

  const traceSample = obs >= 83 ? '100%' : '10%';
  let telemetryValue = 'Request logs + p95 dashboard';
  let telemetryDetail = 'Structured request logs with 7-day retention, plus a p95 latency and error-rate dashboard. No distributed traces yet.';
  let telemetryReason = 'Observability is in the middle of the range: enough to see incidents, not enough to pay for full tracing. Raise it above 66 (or add the Telemetry block) for spans and alerts.';
  if (high(obs) || has('telemetry')) {
    telemetryValue = obs >= 83 ? 'Full traces + SLO alerts' : 'Traces + RED metrics';
    telemetryDetail =
      kind === 'micro'
        ? `OpenTelemetry spans follow a request across intake, queue, worker and delivery. Structured JSON logs are PII-scrubbed, RED metrics track rate/errors/duration, and ${traceSample} of traces are sampled.`
        : kind === 'sidecar'
          ? `The sidecar emits OpenTelemetry spans for every request and the auth/rate-limit decisions around it. Structured logs are PII-scrubbed, RED metrics feed p95/p99 dashboards, and ${traceSample} of traces are sampled.`
          : `OpenTelemetry spans wrap ui → handler → store → response. Structured JSON logs are PII-scrubbed, RED metrics feed p95/p99 dashboards, and ${traceSample} of traces are sampled.`;
    telemetryReason =
      obs >= 83
        ? 'Observability is maxed: full tracing, SLO burn alerts and paging are on by default.'
        : 'Observability is high or the Telemetry block is on: traces and alerts are worth the extra metadata and egress cost.';
  } else if (low(obs)) {
    telemetryValue = 'Errors only';
    telemetryDetail = 'Error logs with 7-day retention. No traces, metrics or paging yet.';
    telemetryReason = 'Observability is low: the prototype ships with the minimum needed to debug, and should raise it before real traffic arrives.';
  }
  const telemetryPlan: StrategyDecision = {
    key: 'telemetry',
    label: 'Telemetry',
    value: telemetryValue,
    detail: telemetryDetail,
    reason: telemetryReason,
  };
  const decisions: StrategyDecision[] = [architecture, dataPlan, telemetryPlan];

  /* ---------------- Stack table ---------------- */

  let computeChoice = 'Cloudflare Workers';
  let computeWhy = 'Scale-to-zero compute with predictable per-request pricing.';
  if (kind === 'micro') {
    computeChoice = 'Workers + Durable Objects + Queues';
    computeWhy = 'Intake validates and enqueues; workers scale on queue depth; Durable Objects own per-item locks.';
  } else if (kind === 'sidecar') {
    computeChoice = 'Cloudflare Workers + policy sidecar';
    computeWhy = 'The sidecar terminates auth, rate limits and tracing; the program only runs business blocks.';
  } else if (kind === 'edge') {
    computeChoice = 'Cloudflare Workers (edge)';
    computeWhy = 'Runs within ~50 ms of most visitors and never waits for a cold container.';
  } else if (kind === 'perf') {
    computeChoice = 'Workers + worker pool';
    computeWhy = 'Heavy work runs in a bounded pool while the form response stays at the edge.';
  }

  let dataChoice = 'Postgres (Neon) · serverless';
  let dataWhy = 'Room to grow, branchable previews and point-in-time restore.';
  if (dataValue === 'Single D1 database, no sharding') {
    dataChoice = 'SQLite (D1)';
    dataWhy = 'Single-writer simplicity at a fraction of the monthly cost.';
  } else if (high(cons) && dataValue === 'Single primary, no sharding') {
    dataChoice = 'Postgres (Neon) · strong reads';
    dataWhy = 'Transactions and a unique reference keep double-submissions out of the store.';
  } else if (dataValue === 'Sharded by item key') {
    dataChoice = 'Postgres (Neon) · 4 shards';
    dataWhy = 'Hash-partitioned on item_id; each shard keeps its own unique reference index.';
  } else if (dataValue === 'Time-partitioned + read replica') {
    dataChoice = 'Postgres (Neon) · monthly partitions';
    dataWhy = 'Range-partitioned on created_at with a read replica for catalog reads.';
  }

  let cacheChoice = 'Not yet';
  let cacheWhy = 'Add the Cache block when read traffic starts to climb.';
  if (has('cache')) {
    cacheChoice = `Workers KV · ${cacheTtl(sliders)} TTL`;
    cacheWhy = 'Repeat reads are served at the edge; every write purges the key.';
  } else if (high(speed)) {
    cacheChoice = 'Workers Cache API';
    cacheWhy = 'Static shell and read-only fragments are cached at the edge.';
  }

  const queueRecommended = rel >= 74 || conc >= 72;
  const usesQueue = has('queue') || queueRecommended;
  const messagingChoice = usesQueue ? 'Cloudflare Queues · 3 retries + DLQ' : 'Inline writes';
  const messagingWhy = usesQueue
    ? 'Bursts are absorbed, and the confirmation email retries without blocking the form.'
    : 'Fewer moving parts while volume is low.';

  const stack: Strategy['stack'] = [
    { layer: 'Compute', choice: computeChoice, why: computeWhy },
    { layer: 'Architecture', choice: architecture.value, why: architecture.reason },
    { layer: 'Data', choice: dataChoice, why: dataWhy },
    { layer: 'Partitioning', choice: dataPlan.value, why: dataPlan.detail },
    { layer: 'Cache', choice: cacheChoice, why: cacheWhy },
    { layer: 'Messaging', choice: messagingChoice, why: messagingWhy },
    {
      layer: 'Interfaces',
      choice: [has('api') ? 'REST API · /api/v1' : null, has('mcp') ? 'MCP server · tools + resources' : null]
        .filter(Boolean)
        .join(' + ') || 'UI only',
      why: has('api')
        ? 'The REST surface is generated with OpenAPI docs, schema validation and bearer auth when security is high.'
        : has('mcp')
          ? 'The MCP surface lets coding agents call the same handlers the UI uses.'
          : 'The program currently ships a UI only; enable the API or MCP output in the brief to add a machine surface.',
    },
    {
      layer: 'Delivery',
      choice: 'Resend + React Email',
      why: `${spec.io.outbound} rendered from the ${spec.output.label.toLowerCase()} template, with delivery webhooks.`,
    },
    { layer: 'Telemetry', choice: telemetryPlan.value, why: telemetryPlan.detail },
    {
      layer: 'Security',
      choice:
        high(sec) || has('auth') || has('ratelimit')
          ? 'Turnstile + rate limits + signed sessions'
          : 'TLS + schema validation',
      why:
        high(sec) || has('auth') || has('ratelimit')
          ? 'Bots and bursts stop before the handler; PII is encrypted at rest.'
          : 'Baseline protections without adding friction to the form.',
    },
  ];

  /* ---------------- Topology ---------------- */

  const outboundShort = spec.io.outbound.replace(/\s*email$/i, '');
  const topology: Strategy['topology'] = [];
  if (kind === 'micro') {
    topology.push({ label: 'Edge', sub: high(speed) ? 'Workers · 300 cities' : 'Worker · home region' });
    if (has('cache')) topology.push({ label: 'Cache', sub: `KV · ${cacheTtl(sliders)}` });
    topology.push({ label: 'Intake', sub: 'validate + enqueue' });
    topology.push({ label: 'Queue', sub: 'retry ×3 + DLQ' });
    topology.push({ label: 'Workers', sub: 'per-item locks', accent: true });
    if (has('api')) topology.push({ label: 'API', sub: '/api/v1 · OpenAPI' });
    if (has('mcp')) topology.push({ label: 'MCP', sub: 'tools + resources' });
    if (has('realtime')) topology.push({ label: 'Live', sub: 'WebSocket fan-out' });
    topology.push({ label: 'Data', sub: dataShort });
    topology.push({ label: 'Outbound', sub: outboundShort });
  } else if (kind === 'sidecar') {
    topology.push({ label: 'Edge', sub: high(speed) ? 'Workers · 300 cities' : 'Worker · home region' });
    if (has('cache')) topology.push({ label: 'Cache', sub: `KV · ${cacheTtl(sliders)}` });
    topology.push({ label: 'Sidecar', sub: 'auth · limits · traces' });
    topology.push({ label: 'Program', sub: `${blockCount} blocks`, accent: true });
    if (has('api')) topology.push({ label: 'API', sub: '/api/v1 · OpenAPI' });
    if (has('mcp')) topology.push({ label: 'MCP', sub: 'tools + resources' });
    topology.push({ label: 'Data', sub: dataShort });
    topology.push({ label: 'Outbound', sub: outboundShort });
  } else {
    topology.push({ label: 'Edge', sub: high(speed) ? 'Workers · 300 cities' : 'Worker · home region' });
    if (has('cache')) topology.push({ label: 'Cache', sub: `KV · ${cacheTtl(sliders)}` });
    topology.push({ label: 'Program', sub: `${blockCount} blocks`, accent: true });
    if (has('api')) topology.push({ label: 'API', sub: '/api/v1 · OpenAPI' });
    if (has('mcp')) topology.push({ label: 'MCP', sub: 'tools + resources' });
    if (has('realtime')) topology.push({ label: 'Live', sub: 'WebSocket fan-out' });
    topology.push({ label: 'Data', sub: dataShort });
    topology.push({ label: 'Outbound', sub: outboundShort });
  }

  /* ---------------- What the generated code does ---------------- */

  const opt: { weight: number; text: string }[] = [];
  if (kind === 'micro') {
    opt.push({
      weight: conc + 15,
      text: 'Intake, queue workers and delivery deploy separately, so a Friday spike only scales the worker tier.',
    });
  }
  if (kind === 'sidecar') {
    opt.push({
      weight: sec + obs + 20,
      text: 'Auth, rate limits and tracing live in a sidecar, so policy ships without touching the business blocks.',
    });
  }
  if (has('cache') || high(speed)) {
    const ttl = cacheTtl(sliders);
    opt.push({
      weight: speed + (has('cache') ? 12 : 0),
      text: `${spec.itemsLabel} reads hit the edge cache (${ttl} TTL); repeat views skip the origin.`,
    });
  }
  if (high(perf)) {
    opt.push({ weight: perf, text: 'Writes are batched and the option list is memoized once per program revision.' });
  }
  if (high(rel)) {
    opt.push({ weight: rel, text: 'Every write retries three times with exponential backoff and an idempotency key.' });
  }
  if (conc >= 72 || has('queue')) {
    opt.push({ weight: conc + 10, text: 'Writes pass through a queue and per-item locks, so spikes wait instead of failing.' });
  }
  if (high(cost)) {
    opt.push({ weight: cost, text: 'Workers scale to zero between submissions; there is no idle container bill.' });
  }
  if (high(sec) || has('auth') || has('ratelimit')) {
    opt.push({ weight: sec + 10, text: 'Email gate, rate limiting and schema validation run before the handler.' });
  }
  if (high(obs) || has('telemetry')) {
    opt.push({ weight: obs + 10, text: 'Every request carries a trace id; p95 latency and error rate feed alerts.' });
  }
  if (high(cons)) {
    opt.push({ weight: cons, text: 'Transactions and a unique reference keep double-submissions out of the store.' });
  }
  opt.push(
    { weight: 22, text: 'One generated contract is shared by the interface and handler, so field names cannot drift.' },
    { weight: 18, text: 'Every block is regenerated from the same brief and tuning bars, so code and runbook never disagree.' },
  );
  const optimizations = opt
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((o) => o.text);

  /* ---------------- Trade-offs ---------------- */

  const trade: { weight: number; text: string }[] = [];
  if (kind === 'micro') {
    trade.push({
      weight: conc + 12,
      text: 'Three deployables and a queue replace one bundle; traces must cross service boundaries and local dev needs a queue runner.',
    });
  }
  if (kind === 'sidecar') {
    trade.push({
      weight: sec + obs + 10,
      text: 'Every request takes one extra hop through the sidecar, and its config becomes a deploy-time dependency.',
    });
  }
  if (high(perf) && dataValue !== 'Single D1 database, no sharding') {
    trade.push({ weight: perf, text: 'Monthly partitions need a scheduled job to create next month’s partition and archive old ones.' });
  }
  if (high(speed) && high(cons)) {
    trade.push({
      weight: speed + cons,
      text: 'The cache holds read-only fragments; availability bypasses it so seat counts stay exact.',
    });
  } else if (high(speed)) {
    trade.push({ weight: speed, text: 'Cached reads can be up to 60 seconds stale; the form always reads live capacity.' });
  }
  if (high(rel)) {
    trade.push({ weight: rel, text: 'Retries add an idempotency write — about one extra round trip per submission.' });
  }
  if (conc >= 72 || has('realtime')) {
    trade.push({ weight: conc + 5, text: 'Locks and live channels add Durable Objects to the ops surface.' });
  }
  if (high(cost)) {
    trade.push({ weight: cost, text: 'Scale-to-zero adds a 200–400 ms cold start after quiet periods.' });
  }
  if (high(sec) || has('auth')) {
    trade.push({ weight: sec, text: 'The email gate adds one step before a first-time visitor can submit.' });
  }
  if (high(cons)) {
    trade.push({ weight: cons, text: 'Strong reads and transactions add roughly 15 ms to p95.' });
  }
  if (high(obs)) {
    trade.push({ weight: obs, text: 'Full tracing stores more request metadata; logs are scrubbed for PII before export.' });
  }
  trade.push(
    { weight: 15, text: 'The defaults favor a small ops surface over squeezing the last millisecond.' },
    { weight: 14, text: 'A single home region keeps costs low; add edge caching if traffic spreads.' },
  );
  const tradeoffs = trade
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((t) => t.text);

  /* ---------------- Rollout ---------------- */

  let nextTitle = 'Add edge caching';
  let nextBody = 'Once repeat traffic shows up, enable the Cache block and compare p95 before and after.';
  if (kind === 'micro') {
    nextTitle = 'Split the hot path';
    nextBody = 'Move the outbound email and audit write to queue workers, then load-test intake with 10× Friday traffic.';
  } else if (kind === 'sidecar') {
    nextTitle = 'Tune the sidecar';
    nextBody = 'Move auth and rate-limit rules into the sidecar config, canary 10% of traffic and watch the added hop.';
  } else if (kind === 'cons') {
    nextTitle = 'Add a read replica';
    nextBody = 'Route listing reads to a Postgres replica and keep the submission path on the primary.';
  } else if (kind === 'edge') {
    nextTitle = 'Widen the edge';
    nextBody = 'Turn on edge caching for read-only fragments and measure the p95 drop by region.';
  } else if (kind === 'cost') {
    nextTitle = 'Right-size the plan';
    nextBody = 'Set a monthly spend cap, review idle hours and move cold archives to R2.';
  } else if (kind === 'perf') {
    nextTitle = 'Watch the hot partition';
    nextBody = 'Load-test the worker pool at 5× traffic, then add the read replica when reads pass 70% of queries.';
  }

  const defaultRollout: Strategy['rollout'] = [
    {
      phase: 'Now',
      title: 'Preview & invite',
      body: `Ship to the preview URL, seed the store with real ${spec.itemsLabel.toLowerCase()}, and invite 20 people from the waitlist.`,
    },
    {
      phase: 'Week 1',
      title: 'Watch four numbers',
      body: `Alert if p95 passes ${latencyMs} ms, errors pass 1%, or ${spec.storage.label} stalls for an hour.`,
    },
    { phase: 'Week 2–4', title: nextTitle, body: nextBody },
  ];

  if (facts?.system) {
    const computeLabel = [facts.processorRuntime, facts.processorHosting].filter(Boolean).join(' · ') || computeChoice;
    const storeLabel =
      facts.storeKind === 'd1'
        ? 'SQLite (D1)'
        : facts.storeKind === 'postgres'
          ? `PostgreSQL${facts.storeHosting ? ` · ${facts.storeHosting}` : ''}`
          : facts.storeRuntime || facts.storeHosting
            ? [facts.storeRuntime, facts.storeHosting].filter(Boolean).join(' · ')
            : dataChoice;
    const interfaceLabel = [facts.interfaceRuntime, facts.interfaceHosting].filter(Boolean).join(' · ');
    const systemName =
      facts.storeKind === 'd1'
        ? 'Cloudflare Workers + D1'
        : facts.storeKind === 'postgres'
          ? 'Cloudflare Workers + PostgreSQL'
          : 'System blocks';
    const systemSummary = `Built from your brief, ${spec.title} runs from the contract's system blocks: ${interfaceLabel || 'frontend'} → ${computeLabel || 'backend'} → ${storeLabel}${facts.queue ? ' + queue' : ''}.`;
    const systemArchitecture: StrategyDecision = {
      key: 'architecture',
      label: 'Architecture',
      value: computeLabel || 'Backend service',
      detail: `Resolved from the system blocks: ${[
        interfaceLabel ? `frontend ${interfaceLabel}` : null,
        computeLabel ? `backend ${computeLabel}` : null,
        `store ${storeLabel}`,
        facts.modifiers.length ? `modifiers ${facts.modifiers.join(', ')}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}.`,
      reason:
        'System blocks are the single source of truth — developer runtimes and tuning recommendations resolve here, ahead of the tuning-bar heuristics.',
    };
    const systemData: StrategyDecision =
      facts.storeKind === 'd1'
        ? {
            key: 'data',
            label: 'Data & scaling',
            value: 'Single D1 database, no sharding',
            detail: `One SQLite (D1) database owned by the ${facts.storeId ?? 'database'} block; ${spec.storage.collection} records live in D1 with no Postgres partitioning or sharding.`,
            reason: 'The store block resolves to SQLite · Cloudflare D1 — storage plans follow the block runtime, not tuning heuristics.',
          }
        : facts.storeKind === 'postgres'
          ? {
              key: 'data',
              label: 'Data & scaling',
              value: 'External PostgreSQL',
              detail: `PostgreSQL (${facts.storeHosting ?? 'External provider'}) owned by the ${facts.storeId ?? 'database'} block; schema and connection string are wired through config.`,
              reason: 'The store block explicitly resolves to PostgreSQL — storage plans follow the block runtime.',
            }
          : {
              key: 'data',
              label: 'Data & scaling',
              value: storeLabel,
              detail: `Store from the ${facts.storeId ?? 'store'} block: ${storeLabel}.`,
              reason: 'The store block is the source of truth for storage.',
            };
    const systemDecisions: StrategyDecision[] = [systemArchitecture, systemData, telemetryPlan];
    const systemStack: Strategy['stack'] = stack.map((row) => {
      if (row.layer === 'Compute') return { layer: 'Compute', choice: computeLabel, why: 'Resolved from the backend block runtime/hosting.' };
      if (row.layer === 'Architecture') return { layer: 'Architecture', choice: systemArchitecture.value, why: systemArchitecture.reason };
      if (row.layer === 'Data') return { layer: 'Data', choice: storeLabel, why: 'Resolved from the store block runtime/hosting.' };
      if (row.layer === 'Partitioning') return { layer: 'Partitioning', choice: systemData.value, why: systemData.detail };
      if (row.layer === 'Cache')
        return { layer: 'Cache', choice: facts.cache ? `Workers KV · ${cacheTtl(sliders)} TTL` : cacheChoice, why: cacheWhy };
      if (row.layer === 'Messaging')
        return {
          layer: 'Messaging',
          choice: facts.queue ? 'Cloudflare Queues · jobs + retries' : messagingChoice,
          why: messagingWhy,
        };
      return row;
    });
    const systemTopology: Strategy['topology'] = [];
    if (interfaceLabel) systemTopology.push({ label: 'Frontend', sub: interfaceLabel });
    systemTopology.push({ label: 'Backend', sub: computeLabel, accent: true });
    if (facts.cache) systemTopology.push({ label: 'Cache', sub: 'KV' });
    if (facts.queue) systemTopology.push({ label: 'Queue', sub: 'jobs + retries' });
    systemTopology.push({ label: 'Data', sub: storeLabel });
    systemTopology.push({ label: 'Outbound', sub: outboundShort });
    const filterStoreClaims = (line: string) =>
      !(facts.storeKind === 'd1' && /partition|shard|postgres/i.test(line));
    const systemOptimizations = optimizations.filter(filterStoreClaims);
    if (!systemOptimizations.length) {
      systemOptimizations.push('System blocks are the single source of truth for runtime, storage and config.');
    }
    const systemTradeoffs = tradeoffs.filter(filterStoreClaims);
    if (!systemTradeoffs.length) {
      systemTradeoffs.push('A single region and one managed database keep operations simple; revisit when traffic grows.');
    }
    const systemRollout: Strategy['rollout'] = [
      defaultRollout[0],
      defaultRollout[1],
      {
        phase: 'Week 2–4',
        title: facts.storeKind === 'd1' ? 'Watch D1 size' : 'Review the store plan',
        body:
          facts.storeKind === 'd1'
            ? 'Review D1 read/write volume and archive cold rows to R2 when the database grows.'
            : 'Review the store connection pool and schema migrations with real traffic.',
      },
    ];
    return {
      name: systemName,
      summary: systemSummary,
      fit: trimFit(idea),
      target: targetForFacts(facts, sliders, optional),
      slos: {
        latency: `${latencyMs} ms`,
        availability: `${availability}%`,
        throughput: `${throughput.toLocaleString('en-US')} req/s`,
        recovery,
      },
      cost: costRange,
      decisions: systemDecisions,
      topology: systemTopology,
      stack: systemStack,
      optimizations: systemOptimizations,
      tradeoffs: systemTradeoffs,
      rollout: systemRollout,
    };
  }

  return {
    name,
    summary,
    fit: trimFit(idea),
    target: targetFor(sliders, optional),
    slos: {
      latency: `${latencyMs} ms`,
      availability: `${availability}%`,
      throughput: `${throughput.toLocaleString('en-US')} req/s`,
      recovery,
    },
    cost: costRange,
    decisions,
    topology,
    stack,
    optimizations,
    tradeoffs,
    rollout: defaultRollout,
  };
}
