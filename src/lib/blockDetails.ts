import { kindLabel } from '../data/config';
import type { AppSpec, BlockDef, BlockKey, OptionalMap, Sliders } from '../types';
import { cacheTtl, high, latencyTarget } from './strategy';

export interface DetailRow {
  label: string;
  value: string;
}

export interface SchemaColumn {
  column: string;
  type: string;
  note: string;
}

export interface BlockDetails {
  summary: string;
  rows: DetailRow[];
  schema?: SchemaColumn[];
}

function singular(input: string): string {
  if (/ies$/i.test(input)) return input.replace(/ies$/i, 'y');
  if (/(ses|xes|zes|ches|shes)$/i.test(input)) return input.slice(0, -2);
  if (/s$/i.test(input) && !/ss$/i.test(input)) return input.slice(0, -1);
  return input;
}

function fieldSummary(spec: AppSpec): string {
  return spec.fields
    .map((field) => `${field.label} (${field.type}${field.required ? ', required' : ', optional'})`)
    .join(' · ');
}

/** The components inside a block, shown in the inspector when it is clicked. */
export function getBlockDetails(
  spec: AppSpec,
  block: BlockDef,
  sliders: Sliders,
  optional: OptionalMap,
  present: Set<BlockKey>,
): BlockDetails {
  const id: BlockKey = block.id;
  const fieldIds = spec.fields.map((field) => field.id);
  const hasOptional = (key: BlockKey): boolean => Boolean(optional[key]);
  const limit = sliders.security >= 83 ? 6 : 10;
  const burst = 5;
  const batch = 10 + Math.round(sliders.performance / 8);
  const concurrency = 8 + Math.round(sliders.concurrency / 8);

  switch (id) {
    case 'ui': {
      const includes = ['reference'];
      if (spec.processing.priceFromItem) includes.push('total');
      if (present.has('io')) includes.push('email preview');
      return {
        summary: block.role,
        rows: [
          ...spec.fields.map((field) => ({
            label: `Field · ${field.label}`,
            value: `${field.type}${field.required ? ' · required' : ' · optional'}${
              field.type === 'select' && field.options?.length ? ` · ${field.options.length} choices` : ''
            }`,
          })),
          ...spec.items.slice(0, 3).map((item) => ({
            label: `Option · ${item.title}`,
            value: `${item.price !== undefined ? `$${item.price} · ` : ''}${item.badge ?? item.meta}`,
          })),
          { label: 'Result', value: `${spec.output.label} · ${spec.output.kind}` },
          { label: 'Result title', value: spec.successTitle },
          { label: 'Includes', value: includes.join(', ') },
        ],
      };
    }
    case 'io':
      return {
        summary: block.role,
        rows: [
          { label: 'Inbound', value: spec.io.inbound },
          { label: 'Outbound', value: spec.io.outbound },
          { label: 'Payload', value: fieldIds.join(', ') },
          { label: 'Delivery detail', value: spec.io.outboundDetail },
          { label: 'Mode', value: hasOptional('queue') ? 'queued with retries' : 'direct send' },
        ],
      };
    case 'storage': {
      const engine = high(sliders.consistency) ? 'Postgres (Neon)' : high(sliders.cost) ? 'SQLite (D1)' : 'Postgres (Neon)';
      const typeFor = (type: string): string => {
        switch (type) {
          case 'number':
            return 'numeric';
          case 'date':
            return 'timestamptz';
          default:
            return 'text';
        }
      };
      return {
        summary: block.role,
        rows: [
          { label: 'Engine', value: engine },
          { label: 'Collection', value: spec.storage.collection },
          { label: 'Columns', value: [...fieldIds, 'reference', 'created_at'].join(', ') },
          { label: 'Seeded with', value: `${spec.storage.seedCount} ${spec.storage.label}` },
          { label: 'Guard', value: spec.processing.capacityFromItem ? 'remaining >= 0' : 'unique reference' },
          { label: 'Tuning', value: block.tags.join(' · ') },
        ],
        schema: [
          { column: 'id', type: 'uuid', note: 'primary key' },
          ...spec.fields.map((field) => ({
            column: field.id,
            type: typeFor(field.type),
            note: field.required ? 'required' : 'nullable',
          })),
          { column: 'reference', type: 'text', note: 'unique' },
          ...(spec.processing.capacityFromItem
            ? [{ column: 'remaining', type: 'integer', note: 'check (remaining >= 0)' }]
            : []),
          { column: 'created_at', type: 'timestamptz', note: 'default now()' },
        ],
      };
    }
    case 'processing':
      return {
        summary: block.role,
        rows: [
          ...spec.processing.rules.map((rule, index) => ({ label: `Rule ${index + 1}`, value: rule })),
          ...(spec.processing.priceFromItem ? [{ label: 'Price', value: 'taken from the chosen option' }] : []),
          ...(spec.processing.capacityFromItem ? [{ label: 'Capacity', value: 'one place held per submission' }] : []),
          { label: 'Reference', value: `${spec.processing.referencePrefix}- + 4 characters` },
        ],
      };
    case 'api':
      return {
        summary: block.role,
        rows: [
          { label: 'Base path', value: '/api/v1' },
          { label: 'Routes', value: `GET /${spec.storage.collection} · POST /${spec.storage.collection} · GET /${spec.storage.collection}/:id` },
          { label: 'Auth', value: present.has('auth') || present.has('ratelimit') ? 'Bearer token + rate limit' : 'Public + schema validation' },
          { label: 'Request schema', value: `{ ${fieldIds.join(', ')} }` },
          { label: 'Docs', value: 'OpenAPI 3.1 at /api/v1/openapi.json' },
        ],
      };
    case 'mcp':
      return {
        summary: block.role,
        rows: [
          { label: 'Transport', value: 'HTTP + server-sent events' },
          { label: 'Tools', value: `list_${spec.storage.collection} · create_${singular(spec.storage.collection)} · get_availability` },
          { label: 'Resources', value: `${singular(spec.storage.collection)}://item` },
          { label: 'Prompts', value: `${singular(spec.storage.collection)}_assist` },
          { label: 'Protocol', value: 'MCP 2025-06-18' },
        ],
      };
    case 'cache':
      return {
        summary: block.role,
        rows: [
          { label: 'Key', value: `GET /${spec.itemsLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` },
          { label: 'TTL', value: cacheTtl(sliders) },
          { label: 'Store', value: 'Workers KV · edge' },
          { label: 'Policy', value: 'cache-aside + stale-while-revalidate' },
          { label: 'Purge', value: `on ${singular(spec.storage.collection)}.created` },
        ],
      };
    case 'queue':
      return {
        summary: block.role,
        rows: [
          { label: 'Topic', value: `${singular(spec.storage.collection)}.created` },
          { label: 'Consumers', value: `store.${spec.storage.collection}, ${spec.io.outbound.toLowerCase()}` },
          { label: 'Retries', value: '3 · exponential backoff' },
          { label: 'Dead letter', value: `dlq.${spec.storage.collection}Events` },
          { label: 'Throughput', value: `batch ${batch} · concurrency ${concurrency}` },
        ],
      };
    case 'realtime':
      return {
        summary: block.role,
        rows: [
          { label: 'Channel', value: `${spec.storage.collection}:live` },
          { label: 'Events', value: `${singular(spec.storage.collection)}.created · ${singular(spec.storage.collection)}.held` },
          { label: 'Clients', value: 'WebSocket · SSE fallback' },
          { label: 'Heartbeat', value: '25s' },
        ],
      };
    case 'auth':
      return {
        summary: block.role,
        rows: [
          { label: 'Gate', value: 'before the interface' },
          { label: 'Method', value: 'email OTP + signed session' },
          { label: 'Session TTL', value: '30 minutes' },
          { label: 'Protects', value: 'submit and store reads' },
        ],
      };
    case 'search':
      return {
        summary: block.role,
        rows: [
          { label: 'Binds to', value: `${spec.itemsLabel.toLowerCase()} list` },
          { label: 'Matches', value: 'title · subtitle · meta' },
          { label: 'Index', value: 'in-memory' },
          { label: 'Debounce', value: '80 ms' },
        ],
      };
    case 'ratelimit':
      return {
        summary: block.role,
        rows: [
          { label: 'Scope', value: `POST /${spec.storage.collection}` },
          { label: 'Limit', value: `${limit} requests / minute / IP` },
          { label: 'Burst', value: String(burst) },
          { label: 'Action', value: '429 + Retry-After' },
          { label: 'Abuse check', value: 'Turnstile when a limit is hit' },
        ],
      };
    case 'telemetry':
      return {
        summary: block.role,
        rows: [
          { label: 'Traces', value: 'interface → fn → store → interface' },
          { label: 'Metrics', value: `p50 · p95 · error_rate · ${singular(spec.storage.collection)}_created` },
          { label: 'Logs', value: 'structured JSON · PII scrubbed' },
          { label: 'Sample rate', value: sliders.observability >= 83 ? '100%' : '10%' },
          { label: 'Alert', value: `p95 > ${latencyTarget(sliders, optional)} ms` },
        ],
      };
    default:
      if (block.custom) {
        return {
          summary: block.role,
          rows: [
            { label: 'Kind', value: kindLabel(block.kind) },
            { label: 'Function', value: block.role || '—' },
            { label: 'Placement', value: block.lane ?? 'auto' },
            { label: 'Source', value: 'developer' },
          ],
        };
      }
      return {
        summary: block.role,
        rows: [{ label: 'Fields', value: fieldSummary(spec) }],
      };
  }
}
