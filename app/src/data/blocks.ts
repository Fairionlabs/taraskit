import type { Audience, BlockKind, BlockKey, BlockPort, LaneId } from '../types';

/**
 * The block language, defined in one place.
 *
 * A block is the stripped-down MVP component that makes the app work on one
 * machine. Input and output are NOT blocks — they are directions on a port.
 *
 * Kinds:
 *   interface — the external boundary: audience + channel, with in/out ports
 *   processor — the app's logic (internal in → internal out)
 *   store     — persistence (internal write / read)
 *   modifier  — a non-functional aspect wrapped around another port
 */

export type BlockGroup = 'interface' | 'loop' | 'modifier';

export interface BlockMeta {
  key: BlockKey;
  kind: BlockKind;
  group: BlockGroup;
  label: string;
  hint: string;
  /** Interfaces only: who is on the other side. */
  audience?: Audience;
  /** Interfaces only: the wire (ui, http, mcp, email). */
  channel?: string;
  /** Typed ports — direction is a property of the port. */
  ports: BlockPort[];
}

export const BLOCKS: BlockMeta[] = [
  /* ---------------- Interfaces (external boundary) ---------------- */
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

  /* ---------------- Core loop (always internal) ---------------- */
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

  /* ---------------- Modifiers (non-functional aspects) ---------------- */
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

export const BLOCK_BY_KEY = Object.fromEntries(BLOCKS.map((block) => [block.key, block])) as Record<BlockKey, BlockMeta>;

export const INTERFACE_KEYS: BlockKey[] = BLOCKS.filter((block) => block.group === 'interface').map((block) => block.key);
export const LOOP_KEYS: BlockKey[] = BLOCKS.filter((block) => block.group === 'loop').map((block) => block.key);
export const MODIFIER_KEYS: BlockKey[] = BLOCKS.filter((block) => block.group === 'modifier').map((block) => block.key);

/** Interface toggles the developer picks in the brief (UI is the human default). */
export const TOGGLEABLE_INTERFACES: BlockKey[] = ['api', 'mcp'];

export function isModifierKey(key: BlockKey): boolean {
  return MODIFIER_KEYS.includes(key);
}

export function isLoopKey(key: BlockKey): boolean {
  return LOOP_KEYS.includes(key);
}

/** Interface toggles + modifiers live in the optional map; loop blocks are always derived. */
export function isOptionalKey(key: BlockKey): boolean {
  return isModifierKey(key) || TOGGLEABLE_INTERFACES.includes(key);
}

export const LANES: { id: LaneId; title: string }[] = [
  { id: 'interfaces', title: 'Interfaces' },
  { id: 'loop', title: 'Core loop' },
  { id: 'modifiers', title: 'Modifiers' },
];

export function laneForKind(kind: BlockKind): LaneId {
  if (kind === 'modifier') return 'modifiers';
  if (kind === 'interface') return 'interfaces';
  return 'loop';
}

/** System blocks are deployables/components that use the system graph view. */
export function isSystemKind(kind: BlockKind): boolean {
  return kind === 'dependency' || kind === 'processor' || kind === 'store' || kind === 'interface';
}

export function isKnownBlockKey(key: string): boolean {
  return key in BLOCK_BY_KEY;
}

export function kindLabel(kind: BlockKind): string {
  switch (kind) {
    case 'interface':
      return 'Interface';
    case 'processor':
      return 'Processor';
    case 'store':
      return 'Store';
    case 'modifier':
      return 'Modifier';
    case 'dependency':
      return 'Dependency';
    default:
      return kind;
  }
}

export interface PaletteItem {
  key: BlockKey;
  label: string;
  hint: string;
  group: BlockGroup;
  audience?: Audience;
}

export const PALETTE: PaletteItem[] = BLOCKS.map((block) => ({
  key: block.key,
  label: block.label,
  hint: block.hint,
  group: block.group,
  audience: block.audience,
}));

export const PALETTE_BY_KEY = Object.fromEntries(PALETTE.map((item) => [item.key, item])) as Record<BlockKey, PaletteItem>;
