import { kindLabel, laneForKind, SLIDERS } from '../data/config';
import { validateSystem } from './system';
import { validateModel } from './model';
import type {
  Audience,
  BlockDef,
  BlockKind,
  BlockPort,
  CompiledProgram,
  ConfigEnv,
  CustomBlock,
  LaneId,
  PortDirection,
  SliderKey,
} from '../types';

export type CoopLineKind = 'input' | 'thinking' | 'output' | 'success' | 'error' | 'info';

/** Co-op behaviour mode: build applies changes; plan is read-only analysis + proposals. */
export type CoopMode = 'build' | 'plan';

export interface CoopLine {
  id: string;
  kind: CoopLineKind;
  text: string;
}

export type CoopCommand =
  | { type: 'help' }
  | { type: 'clear' }
  | { type: 'mode'; mode: CoopMode }
  | { type: 'blocks' }
  | { type: 'context' }
  | { type: 'validate' }
  | {
      type: 'add';
      kind: BlockKind;
      label: string;
      role: string;
      lane: LaneId;
      audience?: Audience;
      ports: BlockPort[];
      runtime?: string;
      hosting?: string;
      owns?: string[];
      rules?: string[];
      parent?: string;
      appliesTo?: string[];
    }
  | { type: 'connect'; from: string; to: string; protocol?: string }
  | { type: 'constraint'; text: string }
  | { type: 'config'; action: 'list' }
  | {
      type: 'config';
      action: 'add';
      key: string;
      provider: string;
      env: ConfigEnv;
      note: string;
    }
  | {
      type: 'config';
      action: 'set';
      target: string;
      patch: { key?: string; provider?: string; env?: ConfigEnv; note?: string };
    }
  | { type: 'config'; action: 'remove'; target: string }
  | { type: 'tune'; bar: SliderKey; value: number }
  | { type: 'runtime'; target: string; runtime?: string; hosting?: string }
  | { type: 'system' }
  | { type: 'move'; target: string; lane: LaneId }
  | { type: 'role'; target: string; role: string }
  | { type: 'port'; target: string; direction: PortDirection; name: string; portType: string }
  | { type: 'unport'; target: string; name: string }
  | { type: 'remove'; target: string }
  | { type: 'commit'; message: string }
  | { type: 'natural'; text: string }
  | { type: 'error'; text: string };

export interface CoopCommandInfo {
  command: string;
  args?: string;
  description: string;
  group: 'TarasKit' | 'OpenCode' | 'Window';
}

/** Slash commands offered by the Co-op terminal's autocomplete. */
export const COOP_COMMANDS: CoopCommandInfo[] = [
  { command: '/add', args: '<kind> <label> [--role …] [--runtime …] [--hosting …] [--owns a,b] [--rule …] [--parent id] [--applies-to a,b] [--in name:type] [--out name:type]', description: 'Add a custom or system block', group: 'TarasKit' },
  { command: '/connect', args: '<from> <to> [protocol]', description: 'Connect two blocks or ports', group: 'TarasKit' },
  { command: '/constraint', args: '<text>', description: 'Add a system constraint', group: 'TarasKit' },
  { command: '/config', args: '[list | add KEY --provider "…" --env production|preview|local --note "…" | set KEY --provider … | remove KEY]', description: 'List or edit environment config keys', group: 'TarasKit' },
  { command: '/tune', args: '<bar> <0–100>', description: 'Set a tuning bar (performance, speed, reliability, concurrency, cost, security, observability, consistency)', group: 'TarasKit' },
  { command: '/runtime', args: '<block> <runtime> [| hosting]', description: 'Set a block runtime / hosting', group: 'TarasKit' },
  { command: '/system', description: 'Infer system blocks from the brief', group: 'TarasKit' },
  { command: '/move', args: '<block> <interfaces|loop|modifiers>', description: 'Move a block to another lane', group: 'TarasKit' },
  { command: '/role', args: '<block> <functionality…>', description: 'Change a block’s role', group: 'TarasKit' },
  { command: '/port', args: '<block> <in|out> <name> <type>', description: 'Add a typed port to a block', group: 'TarasKit' },
  { command: '/unport', args: '<block> <name>', description: 'Remove a port from a block', group: 'TarasKit' },
  { command: '/remove', args: '<block>', description: 'Remove a block', group: 'TarasKit' },
  { command: '/plan', description: 'Plan mode — read-only analysis and proposals, no changes', group: 'TarasKit' },
  { command: '/build', description: 'Build mode — apply changes to the blueprint and code', group: 'TarasKit' },
  { command: '/code', description: 'Scaffold the whole app from the blueprint', group: 'TarasKit' },
  { command: '/blocks', description: 'List the current blocks', group: 'TarasKit' },
  { command: '/validate', description: 'Validate the block graph', group: 'TarasKit' },
  { command: '/context', description: 'Show the current Co-op context', group: 'TarasKit' },
  { command: '/commit', args: '[message]', description: 'Commit a snapshot', group: 'TarasKit' },
  { command: '/help', description: 'Show all commands', group: 'OpenCode' },
  { command: '/new', description: 'Start a fresh OpenCode session', group: 'OpenCode' },
  { command: '/sessions', description: 'List OpenCode sessions', group: 'OpenCode' },
  { command: '/status', description: 'Show session status and metrics', group: 'OpenCode' },
  { command: '/models', args: '[provider/model]', description: 'Pick a model', group: 'OpenCode' },
  { command: '/agents', args: '[name]', description: 'Pick an agent', group: 'OpenCode' },
  { command: '/btw', args: '<question>', description: 'Ask a side question without changing the project', group: 'OpenCode' },
  { command: '/init', description: 'Write workspace AGENTS.md', group: 'OpenCode' },
  { command: '/mcps', description: 'List MCP servers', group: 'OpenCode' },
  { command: '/skills', description: 'List skills', group: 'OpenCode' },
  { command: '/compact', description: 'Compact the OpenCode session', group: 'OpenCode' },
  { command: '/clear', description: 'Clear the Co-op transcript', group: 'Window' },
  { command: '/copy', description: 'Copy the last reply', group: 'Window' },
  { command: '/export', description: 'Export the transcript as Markdown', group: 'Window' },
  { command: '/exit', description: 'Close the Co-op window', group: 'Window' },
];

export const COOP_HELP: string[] = [
  'TarasKit',
  '  /add <kind> <label>  (kind: interface | processor | store | modifier | dependency)  [--role "..."] [--lane …] [--audience …] [--runtime …] [--hosting …] [--owns a,b] [--rule "..."] [--parent id] [--applies-to a,b] [--in name:type] [--out name:type]',
  '  /connect <from> <to> [REST|SQL|import|event] · /constraint "<rule>" · /runtime <block> <runtime> [| hosting] · /system',
  '  /config [list | add KEY --provider "…" --env production|preview|local --note "…" | set KEY --provider … | remove KEY] · /tune <bar> <0–100>',
  '  /move <block> <interfaces|loop|modifiers> · /role <block> <functionality…>',
  '  /port <block> <in|out> <name> <type> · /unport <block> <name> · /remove <block>',
  '  /plan · plan mode (read-only — analyze and propose, no changes) · /build · build mode (apply changes)',
  '  /code · scaffold the whole app (UI + Worker API/MCP) from the blueprint',
  '  /blocks · /validate · /context · /commit [message]',
  'OpenCode',
  '  /new · /sessions · /status · /models [provider/model] · /agents [name] · /btw <question> · /init',
  '  /mcps · /skills · /compact · /help',
  '  /themes /settings /connect /update /restart /pair /reload /highlights /debug /diff /usage /stats /plugins /variants /timeline /fork /rename /open /worktrees /cd /undo /redo /share (TUI-only)',
  'Window',
  '  /clear · /copy · /export · /exit',
  'Anything else goes to the AI — e.g. “add a cache block”, “make it faster”, “why this architecture?”',
];

const KIND_ALIASES: Record<string, BlockKind> = {
  interface: 'interface',
  iface: 'interface',
  processor: 'processor',
  logic: 'processor',
  fn: 'processor',
  process: 'processor',
  store: 'store',
  storage: 'store',
  data: 'store',
  modifier: 'modifier',
  mod: 'modifier',
  booster: 'modifier',
  dependency: 'dependency',
  dep: 'dependency',
  package: 'dependency',
  lib: 'dependency',
  library: 'dependency',
};

const LANE_ALIASES: Record<string, LaneId> = {
  interfaces: 'interfaces',
  interface: 'interfaces',
  loop: 'loop',
  core: 'loop',
  modifiers: 'modifiers',
  modifier: 'modifiers',
  boosters: 'modifiers',
};

const AUDIENCE_ALIASES: Record<string, Audience> = {
  human: 'human',
  people: 'human',
  program: 'program',
  programs: 'program',
  machine: 'program',
  agent: 'agent',
  agents: 'agent',
  llm: 'agent',
  message: 'message',
  messages: 'message',
};

export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) tokens.push(match[1] ?? match[2] ?? match[3]);
  return tokens;
}

function splitFlags(tokens: string[]): { positional: string[]; flags: Record<string, string[]> } {
  const positional: string[] = [];
  const flags: Record<string, string[]> = {};
  let current: string | null = null;
  tokens.forEach((token) => {
    if (token.startsWith('--') && token.length > 2) {
      current = token.slice(2).toLowerCase();
      flags[current] = flags[current] ?? [];
    } else if (current) {
      flags[current].push(token);
    } else {
      positional.push(token);
    }
  });
  return { positional, flags };
}

function parsePortFlag(
  values: string[] | undefined,
  direction: PortDirection,
  kind: BlockKind,
  audience?: Audience,
): BlockPort[] {
  if (!values?.length) return [];
  return values
    .join(' ')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [rawName, ...rest] = entry.split(':');
      const name = rawName.trim() || 'port';
      const portType = rest.join(':').trim() || 'Value';
      const external = kind === 'interface';
      return {
        name,
        direction,
        type: portType,
        boundary: external ? 'external' : 'internal',
        ...(external ? { audience: audience ?? 'program', channel: 'custom' } : {}),
      } as BlockPort;
    });
}

const CONFIG_ENVS: ConfigEnv[] = ['production', 'preview', 'local'];

function normalizeConfigKey(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '_').slice(0, 64);
}

function parseConfigEnv(value: string | undefined): ConfigEnv | null {
  const env = (value ?? '').toLowerCase();
  return CONFIG_ENVS.includes(env as ConfigEnv) ? (env as ConfigEnv) : null;
}

export function parseCommand(raw: string): CoopCommand {
  const input = raw.trim();
  if (!input) return { type: 'error', text: 'Empty command.' };
  if (!input.startsWith('/')) return { type: 'natural', text: input };

  const match = input.match(/^\/(\S+)\s*(.*)$/s);
  const verb = (match?.[1] ?? '').toLowerCase();
  const rest = (match?.[2] ?? '').trim();

  switch (verb) {
    case 'help':
    case '?':
      return { type: 'help' };
    case 'clear':
    case 'cls':
      return { type: 'clear' };
    case 'plan':
      return { type: 'mode', mode: 'plan' };
    case 'build':
      return { type: 'mode', mode: 'build' };
    case 'blocks':
    case 'ls':
      return { type: 'blocks' };
    case 'context':
    case 'ctx':
      return { type: 'context' };
    case 'validate':
    case 'check':
      return { type: 'validate' };
    case 'add': {
      const { positional, flags } = splitFlags(tokenize(rest));
      const kind = KIND_ALIASES[(positional[0] ?? '').toLowerCase()];
      if (!kind) {
        return { type: 'error', text: 'Usage: /add <interface|processor|store|modifier|dependency> <label> [--role "..."] [--runtime …] [--hosting …] [--owns a,b] [--rule "..."] [--parent id] [--applies-to a,b] [--in name:type] [--out name:type]' };
      }
      const label = positional.slice(1).join(' ').trim();
      if (!label) return { type: 'error', text: 'Missing block label. Example: /add modifier PDF export --role "Renders a PDF receipt"' };
      const role = flags.role?.join(' ').trim() || label;
      const lane = LANE_ALIASES[(flags.lane?.[0] ?? '').toLowerCase()] ?? laneForKind(kind);
      const audience =
        kind === 'interface'
          ? AUDIENCE_ALIASES[(flags.audience?.[0] ?? '').toLowerCase()] ?? 'program'
          : undefined;
      const ports = [
        ...parsePortFlag(flags.in, 'in', kind, audience),
        ...parsePortFlag(flags.out, 'out', kind, audience),
      ];
      const list = (values: string[] | undefined): string[] | undefined => {
        if (!values?.length) return undefined;
        const entries = values
          .join(' ')
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean);
        return entries.length ? entries : undefined;
      };
      const runtime = flags.runtime?.join(' ').trim() || undefined;
      const hosting = flags.hosting?.join(' ').trim() || undefined;
      const owns = list(flags.owns);
      const rules = list(flags.rule ?? flags.rules);
      const parent = flags.parent?.[0]?.trim() || undefined;
      const appliesTo = list(flags['applies-to'] ?? flags.applies);
      return {
        type: 'add',
        kind,
        label,
        role,
        lane,
        audience,
        ports,
        ...(runtime ? { runtime } : {}),
        ...(hosting ? { hosting } : {}),
        ...(owns ? { owns } : {}),
        ...(rules ? { rules } : {}),
        ...(parent ? { parent } : {}),
        ...(appliesTo ? { appliesTo } : {}),
      };
    }
    case 'connect': {
      const tokens = tokenize(rest);
      const from = tokens[0];
      const to = tokens[1];
      if (!from || !to) return { type: 'error', text: 'Usage: /connect <from> <to> [protocol]' };
      const protocol = tokens.slice(2).join(' ').trim() || undefined;
      return { type: 'connect', from, to, ...(protocol ? { protocol } : {}) };
    }
    case 'constraint': {
      const text = rest.trim();
      if (!text) return { type: 'error', text: 'Usage: /constraint <rule>' };
      return { type: 'constraint', text };
    }
    case 'config': {
      const tokens = tokenize(rest);
      const action = (tokens[0] ?? '').toLowerCase();
      if (!action || action === 'list' || action === 'ls') return { type: 'config', action: 'list' };
      if (action === 'add') {
        const { positional, flags } = splitFlags(tokens.slice(1));
        const key = normalizeConfigKey(positional[0] ?? '');
        if (!key) {
          return { type: 'error', text: 'Usage: /config add KEY [--provider "…"] [--env production|preview|local] [--note "…"]' };
        }
        let env: ConfigEnv = 'production';
        if (flags.env?.length) {
          const parsedEnv = parseConfigEnv(flags.env[0]);
          if (!parsedEnv) return { type: 'error', text: 'Config env must be production, preview or local.' };
          env = parsedEnv;
        }
        return {
          type: 'config',
          action: 'add',
          key,
          provider: flags.provider?.join(' ').trim() || 'Custom',
          env,
          note: flags.note?.join(' ').trim() ?? '',
        };
      }
      if (action === 'set') {
        const { positional, flags } = splitFlags(tokens.slice(1));
        const target = (positional[0] ?? '').trim();
        if (!target) {
          return {
            type: 'error',
            text: 'Usage: /config set KEY [--key NEW] [--provider "…"] [--env production|preview|local] [--note "…"]',
          };
        }
        const patch: { key?: string; provider?: string; env?: ConfigEnv; note?: string } = {};
        if (flags.key?.length) {
          const nextKey = normalizeConfigKey(flags.key.join(' '));
          if (nextKey) patch.key = nextKey;
        }
        if (flags.provider?.length) patch.provider = flags.provider.join(' ').trim() || 'Custom';
        if (flags.env?.length) {
          const parsedEnv = parseConfigEnv(flags.env[0]);
          if (!parsedEnv) return { type: 'error', text: 'Config env must be production, preview or local.' };
          patch.env = parsedEnv;
        }
        if (flags.note?.length) patch.note = flags.note.join(' ').trim();
        if (!Object.keys(patch).length) {
          return { type: 'error', text: 'Nothing to set — use --key, --provider, --env or --note.' };
        }
        return { type: 'config', action: 'set', target, patch };
      }
      if (action === 'remove' || action === 'rm' || action === 'delete') {
        const target = tokens[1];
        if (!target) return { type: 'error', text: 'Usage: /config remove KEY' };
        return { type: 'config', action: 'remove', target };
      }
      return { type: 'error', text: `Unknown /config action “${action}” — use list, add, set or remove.` };
    }
    case 'tune': {
      const tokens = tokenize(rest);
      const bar = (tokens[0] ?? '').toLowerCase();
      const value = Number(tokens[1]);
      const known = SLIDERS.some((def) => def.key === bar);
      if (!known || tokens.length < 2 || !Number.isFinite(value) || value < 0 || value > 100) {
        return {
          type: 'error',
          text: `Usage: /tune <${SLIDERS.map((def) => def.key).join('|')}> <0–100>`,
        };
      }
      return { type: 'tune', bar: bar as SliderKey, value: Math.round(value) };
    }
    case 'runtime': {
      const tokens = tokenize(rest);
      const target = tokens[0];
      const tail = tokens.slice(1).join(' ').trim();
      if (!target || !tail) return { type: 'error', text: 'Usage: /runtime <block> <runtime> [| hosting]' };
      const [runtimePart, ...hostingParts] = tail.split('|');
      const runtime = runtimePart.trim() || undefined;
      const hosting = hostingParts.join('|').trim() || undefined;
      return { type: 'runtime', target, ...(runtime ? { runtime } : {}), ...(hosting ? { hosting } : {}) };
    }
    case 'system':
      return { type: 'system' };
    case 'move': {
      const tokens = tokenize(rest);
      const target = tokens[0];
      const lane = LANE_ALIASES[(tokens[1] ?? '').toLowerCase()];
      if (!target || !lane) return { type: 'error', text: 'Usage: /move <block> <interfaces|loop|modifiers>' };
      return { type: 'move', target, lane };
    }
    case 'role': {
      const tokens = tokenize(rest);
      const target = tokens[0];
      const role = tokens.slice(1).join(' ').trim();
      if (!target || !role) return { type: 'error', text: 'Usage: /role <block> <functionality…>' };
      return { type: 'role', target, role };
    }
    case 'port': {
      const tokens = tokenize(rest);
      const target = tokens[0];
      const direction = (tokens[1] ?? '').toLowerCase();
      const name = tokens[2];
      const portType = tokens.slice(3).join(' ').trim();
      if (!target || (direction !== 'in' && direction !== 'out') || !name) {
        return { type: 'error', text: 'Usage: /port <block> <in|out> <name> <type>' };
      }
      return { type: 'port', target, direction, name, portType: portType || 'Value' };
    }
    case 'unport': {
      const tokens = tokenize(rest);
      if (!tokens[0] || !tokens[1]) return { type: 'error', text: 'Usage: /unport <block> <port>' };
      return { type: 'unport', target: tokens[0], name: tokens[1] };
    }
    case 'remove':
    case 'rm': {
      const target = tokenize(rest)[0];
      if (!target) return { type: 'error', text: 'Usage: /remove <block>' };
      return { type: 'remove', target };
    }
    case 'commit': {
      return { type: 'commit', message: rest || 'AI Co-op checkpoint' };
    }
    default:
      return { type: 'error', text: `Unknown command /${verb} — type /help` };
  }
}

/** Slash verbs that change the blueprint or app code — blocked while the Co-op is in plan mode. */
export const MUTATING_VERBS = [
  'add',
  'move',
  'role',
  'port',
  'unport',
  'remove',
  'connect',
  'constraint',
  'tune',
  'runtime',
  'system',
  'commit',
  'code',
  'scaffold',
] as const;

export function isMutatingVerb(verb: string): boolean {
  return (MUTATING_VERBS as readonly string[]).includes(verb.toLowerCase());
}

export function blockIdFromLabel(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || `block-${Date.now().toString(36)}`
  );
}

export function findBlock(program: CompiledProgram, target: string): BlockDef | undefined {
  const t = target.trim().toLowerCase();
  if (!t) return undefined;
  return (
    program.blocks.find((block) => block.id.toLowerCase() === t) ??
    program.blocks.find((block) => block.name.toLowerCase() === t) ??
    program.blocks.find((block) => block.signature.toLowerCase() === t) ??
    program.blocks.find((block) => block.id.toLowerCase().includes(t) || block.name.toLowerCase().includes(t))
  );
}

export function describeBlocks(program: CompiledProgram): string[] {
  return program.blocks.map((block) => {
    const kind = block.kind === 'interface' ? `interface · ${block.audience ?? 'external'}` : kindLabel(block.kind);
    const ports = block.ports.map((port) => `${port.direction === 'in' ? '↓' : '↑'}${port.name}:${port.type}`).join(' ');
    return `${block.id}  ${block.name} — ${kind}${block.lane ? ` @${block.lane}` : ''}${ports ? ` · ${ports}` : ''}`;
  });
}

export function validateProject(
  program: CompiledProgram,
  customBlocks: CustomBlock[],
  config?: { key?: string }[],
): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  program.blocks.forEach((block) => {
    if (ids.has(block.id)) errors.push(`duplicate block id: ${block.id}`);
    ids.add(block.id);
    if (!block.name.trim()) errors.push(`${block.id}: missing name`);
    if (!block.role.trim()) errors.push(`${block.id}: missing functionality`);
    if (block.kind === 'interface' && !block.audience) errors.push(`${block.id}: interface needs an audience`);
    block.ports.forEach((port) => {
      if (!port.name.trim()) errors.push(`${block.id}: port has no name`);
      if (port.direction !== 'in' && port.direction !== 'out') {
        errors.push(`${block.id}: port ${port.name} has invalid direction`);
      }
      if (port.boundary === 'external' && !port.audience) {
        errors.push(`${block.id}: external port ${port.name} needs an audience`);
      }
    });
  });
  customBlocks.forEach((custom) => {
    if (!custom.id.trim()) errors.push('custom block has no id');
    if (!custom.label.trim()) errors.push(`${custom.id}: missing label`);
  });
  errors.push(...validateSystem(program, config));
  errors.push(...validateModel(program.model));
  return errors;
}
