import { kindLabel, laneForKind } from '../data/config';
import type {
  Audience,
  BlockDef,
  BlockKind,
  BlockPort,
  CompiledProgram,
  CustomBlock,
  LaneId,
  PortDirection,
} from '../types';

export type CoopLineKind = 'input' | 'thinking' | 'output' | 'success' | 'error' | 'info';

export interface CoopLine {
  id: string;
  kind: CoopLineKind;
  text: string;
}

export type CoopCommand =
  | { type: 'help' }
  | { type: 'clear' }
  | { type: 'blocks' }
  | { type: 'context' }
  | { type: 'validate' }
  | { type: 'add'; kind: BlockKind; label: string; role: string; lane: LaneId; audience?: Audience; ports: BlockPort[] }
  | { type: 'move'; target: string; lane: LaneId }
  | { type: 'role'; target: string; role: string }
  | { type: 'port'; target: string; direction: PortDirection; name: string; portType: string }
  | { type: 'unport'; target: string; name: string }
  | { type: 'remove'; target: string }
  | { type: 'commit'; message: string }
  | { type: 'natural'; text: string }
  | { type: 'error'; text: string };

export const COOP_HELP: string[] = [
  'Tessera',
  '  /add <kind> <label> [--role "..."] [--lane interfaces|loop|modifiers] [--audience human|program|agent|message] [--in name:type] [--out name:type]',
  '  /move <block> <interfaces|loop|modifiers> · /role <block> <functionality…>',
  '  /port <block> <in|out> <name> <type> · /unport <block> <name> · /remove <block>',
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
        return { type: 'error', text: 'Usage: /add <interface|processor|store|modifier> <label> [--role "..."] [--in name:type] [--out name:type]' };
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
      return { type: 'add', kind, label, role, lane, audience, ports };
    }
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

export function validateProject(program: CompiledProgram, customBlocks: CustomBlock[]): string[] {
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
  return errors;
}
