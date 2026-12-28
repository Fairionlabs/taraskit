import { z } from 'zod';
import {
  AudienceSchema,
  BlockKeySchema,
  BlockKindSchema,
  BlockPortSchema,
  LaneIdSchema,
} from './primitives.ts';

/* --------------------------------------------------------------------------
   Developer-authored block edits (AI Co-op)
   -------------------------------------------------------------------------- */

/** A block the developer added: kind, label, functionality, placement, ports. */
export const CustomBlockSchema = z
  .object({
    id: BlockKeySchema,
    kind: BlockKindSchema,
    label: z.string().min(1).max(48),
    role: z.string().min(1).max(240),
    lane: LaneIdSchema.optional(),
    audience: AudienceSchema.optional(),
    channel: z.string().min(1).max(24).optional(),
    ports: z.array(BlockPortSchema).max(12),
  })
  .superRefine((block, ctx) => {
    if (block.kind === 'interface' && !block.audience) {
      ctx.addIssue({ code: 'custom', path: ['audience'], message: 'interface blocks need an audience' });
    }
    if (block.kind !== 'interface' && block.audience) {
      ctx.addIssue({ code: 'custom', path: ['audience'], message: 'only interface blocks take an audience' });
    }
  });

/** Developer edits to an existing block (built-in or custom). */
export const BlockOverrideSchema = z.object({
  role: z.string().min(1).max(240).optional(),
  label: z.string().min(1).max(48).optional(),
  lane: LaneIdSchema.optional(),
  ports: z.array(BlockPortSchema).max(12).optional(),
});

/** Interface toggles + modifiers the project has enabled beyond the closure. */
export const OptionalKeySchema = z.enum([
  'api',
  'mcp',
  'cache',
  'queue',
  'realtime',
  'auth',
  'search',
  'ratelimit',
  'telemetry',
]);

export const OptionalEntrySchema = z.object({
  source: z.enum(['auto', 'manual']),
});

/** The developer's block state: custom blocks, overrides, toggles, removals. */
export const BlockStateSchema = z.object({
  custom: z.array(CustomBlockSchema).max(32),
  overrides: z.record(BlockKeySchema, BlockOverrideSchema),
  enabled: z.partialRecord(OptionalKeySchema, OptionalEntrySchema),
  removed: z.array(BlockKeySchema).max(64),
});

export type CustomBlock = z.infer<typeof CustomBlockSchema>;
export type BlockOverride = z.infer<typeof BlockOverrideSchema>;
export type BlockState = z.infer<typeof BlockStateSchema>;

/* --------------------------------------------------------------------------
   Built-in block registry (the fixed vocabulary)
   -------------------------------------------------------------------------- */

export const BuiltinBlockSchema = z.object({
  key: BlockKeySchema,
  kind: BlockKindSchema,
  group: LaneIdSchema,
  label: z.string().min(1).max(24),
  hint: z.string().max(120),
  audience: AudienceSchema.optional(),
  channel: z.string().max(24).optional(),
  ports: z.array(BlockPortSchema).min(1).max(4),
});

export type BuiltinBlock = z.infer<typeof BuiltinBlockSchema>;

export const BUILTIN_BLOCKS: BuiltinBlock[] = [
  {
    key: 'ui',
    kind: 'interface',
    group: 'interface',
    label: 'UI',
    hint: 'Screens, forms and results for people',
    audience: 'human',
    channel: 'ui',
    ports: [
      { name: 'submit', direction: 'in', type: 'FormValues', boundary: 'external', audience: 'human', channel: 'ui' },
      { name: 'result', direction: 'out', type: 'Result', boundary: 'external', audience: 'human', channel: 'ui' },
    ],
  },
  {
    key: 'api',
    kind: 'interface',
    group: 'interface',
    label: 'API',
    hint: 'REST routes for programs — requests in, responses out',
    audience: 'program',
    channel: 'http',
    ports: [
      { name: 'request', direction: 'in', type: 'HttpRequest', boundary: 'external', audience: 'program', channel: 'http' },
      { name: 'response', direction: 'out', type: 'Collection | Record', boundary: 'external', audience: 'program', channel: 'http' },
    ],
  },
  {
    key: 'mcp',
    kind: 'interface',
    group: 'interface',
    label: 'MCP',
    hint: 'Tools for agents — calls in, results out',
    audience: 'agent',
    channel: 'mcp',
    ports: [
      { name: 'call', direction: 'in', type: 'ToolCall', boundary: 'external', audience: 'agent', channel: 'mcp' },
      { name: 'result', direction: 'out', type: 'ToolResult', boundary: 'external', audience: 'agent', channel: 'mcp' },
    ],
  },
  {
    key: 'io',
    kind: 'interface',
    group: 'interface',
    label: 'Messages',
    hint: 'Outbound email and inbound messages',
    audience: 'message',
    channel: 'email',
    ports: [
      { name: 'receive', direction: 'in', type: 'Message', boundary: 'external', audience: 'message', channel: 'webhook' },
      { name: 'send', direction: 'out', type: 'Notification', boundary: 'external', audience: 'message', channel: 'email' },
    ],
  },
  {
    key: 'processing',
    kind: 'processor',
    group: 'loop',
    label: 'Logic',
    hint: 'Rules, checks and calculations',
    ports: [
      { name: 'input', direction: 'in', type: 'FormValues | Request', boundary: 'internal' },
      { name: 'emit', direction: 'out', type: 'Record', boundary: 'internal' },
    ],
  },
  {
    key: 'storage',
    kind: 'store',
    group: 'loop',
    label: 'Store',
    hint: 'Records, tables and history',
    ports: [
      { name: 'write', direction: 'in', type: 'Record', boundary: 'internal' },
      { name: 'read', direction: 'out', type: 'Collection', boundary: 'internal' },
    ],
  },
  {
    key: 'cache',
    kind: 'modifier',
    group: 'modifier',
    label: 'Cache',
    hint: 'Serve repeat reads from the edge',
    ports: [
      { name: 'read', direction: 'in', type: 'Collection', boundary: 'internal' },
      { name: 'cached', direction: 'out', type: 'Collection', boundary: 'internal' },
    ],
  },
  {
    key: 'queue',
    kind: 'modifier',
    group: 'modifier',
    label: 'Queue',
    hint: 'Buffer writes and retry safely',
    ports: [
      { name: 'emit', direction: 'in', type: 'Record', boundary: 'internal' },
      { name: 'job', direction: 'out', type: 'Job', boundary: 'internal' },
    ],
  },
  {
    key: 'realtime',
    kind: 'modifier',
    group: 'modifier',
    label: 'Realtime',
    hint: 'Push live activity to open tabs',
    ports: [{ name: 'events', direction: 'out', type: 'RecordStream', boundary: 'internal' }],
  },
  {
    key: 'auth',
    kind: 'modifier',
    group: 'modifier',
    label: 'Auth',
    hint: 'Gate the interface with a light sign-in',
    ports: [
      { name: 'request', direction: 'in', type: 'Request', boundary: 'internal' },
      { name: 'session', direction: 'out', type: 'Session', boundary: 'internal' },
    ],
  },
  {
    key: 'search',
    kind: 'modifier',
    group: 'modifier',
    label: 'Search',
    hint: 'Instant filter over the options',
    ports: [
      { name: 'keys', direction: 'in', type: 'Query', boundary: 'internal' },
      { name: 'matches', direction: 'out', type: 'Collection', boundary: 'internal' },
    ],
  },
  {
    key: 'ratelimit',
    kind: 'modifier',
    group: 'modifier',
    label: 'Rate limit',
    hint: 'Stop bursts and bots early',
    ports: [
      { name: 'request', direction: 'in', type: 'Request', boundary: 'internal' },
      { name: 'verdict', direction: 'out', type: 'Allowed | 429', boundary: 'internal' },
    ],
  },
  {
    key: 'telemetry',
    kind: 'modifier',
    group: 'modifier',
    label: 'Telemetry',
    hint: 'Traces, p95 metrics and alerts',
    ports: [{ name: 'spans', direction: 'out', type: 'Trace', boundary: 'internal' }],
  },
];

export const BUILTIN_BLOCK_KEYS = BUILTIN_BLOCKS.map((block) => block.key);
