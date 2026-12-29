import { MODIFIER_KEYS, PALETTE_BY_KEY, SLIDERS } from '../data/config';
import { computeClosure } from './closure';
import type { BlockKey, CommitEntry, ProjectSnapshot } from '../types';

const HISTORY_KEY = 'taraskit:history:v1';
const MAX_COMMITS = 40;

const DESIGN_NAMES: Record<string, string> = {
  workbench: 'Workbench',
  story: 'Story Paper',
  market: 'Night Market',
  spotlight: 'Spotlight',
  signature: 'Workbench',
  swiss: 'Night Market',
  midnight: 'Spotlight',
  gallery: 'Story Paper',
};

function designName(id: string | undefined): string {
  return DESIGN_NAMES[id ?? 'workbench'] ?? id ?? 'design';
}

function fnvHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0').slice(0, 7);
}

export function makeCommitId(message: string, time: number): string {
  return fnvHash(`${message}|${time}|${Math.random()}`);
}

function presentBlocks(snapshot: ProjectSnapshot): BlockKey[] {
  const removed = new Set<BlockKey>(snapshot.removedCore ?? []);
  const optional = snapshot.optional ?? {};
  const core = computeClosure(snapshot.spec, optional).filter((key) => !removed.has(key));
  const modifiers = MODIFIER_KEYS.filter((key) => Boolean(optional[key]));
  return [...core, ...modifiers];
}

/** Human-readable "diff" between two snapshots, shown in the history list. */
export function describeChanges(previous: ProjectSnapshot | null, next: ProjectSnapshot): string[] {
  if (!previous) return ['snapshot saved'];
  const changes: string[] = [];

  if (previous.spec.title !== next.spec.title) {
    changes.push(`app: ${previous.spec.title} → ${next.spec.title}`);
  }

  const before = new Set(presentBlocks(previous));
  const after = new Set(presentBlocks(next));
  before.forEach((key) => {
    if (!after.has(key)) changes.push(`−${PALETTE_BY_KEY[key]?.label ?? key} block`);
  });
  after.forEach((key) => {
    if (!before.has(key)) changes.push(`+${PALETTE_BY_KEY[key]?.label ?? key} block`);
  });

  SLIDERS.forEach((slider) => {
    const from = previous.sliders?.[slider.key];
    const to = next.sliders?.[slider.key];
    if (from !== undefined && to !== undefined && from !== to) {
      changes.push(`${slider.label.toLowerCase()} ${from} → ${to}`);
    }
  });

  if (previous.designId !== next.designId) {
    changes.push(`design: ${designName(previous.designId)} → ${designName(next.designId)}`);
  }

  const hintKeys = ['accent', 'background', 'text', 'surface'] as const;
  const hintChanges = hintKeys.filter((key) => (previous.hints?.[key] ?? null) !== (next.hints?.[key] ?? null));
  if (hintChanges.length) changes.push(`colours: ${hintChanges.join(', ')}`);
  const inspoBefore = previous.hints?.inspiration?.length ?? 0;
  const inspoAfter = next.hints?.inspiration?.length ?? 0;
  if (inspoBefore !== inspoAfter) changes.push(`inspiration links ${inspoBefore} → ${inspoAfter}`);

  const configBefore = new Set((previous.config ?? []).map((item) => item.key));
  const configAfter = new Set((next.config ?? []).map((item) => item.key));
  configBefore.forEach((key) => {
    if (!configAfter.has(key)) changes.push(`−config ${key}`);
  });
  configAfter.forEach((key) => {
    if (!configBefore.has(key)) changes.push(`+config ${key}`);
  });
  const editedConfig = (next.config ?? []).filter((item) => {
    const match = (previous.config ?? []).find((entry) => entry.id === item.id);
    return match && (match.key !== item.key || match.provider !== item.provider || match.env !== item.env);
  });
  if (editedConfig.length) changes.push(`~config ${[...new Set(editedConfig.map((item) => item.key))].join(', ')}`);

  if (previous.selectedOptionId !== next.selectedOptionId) {
    changes.push('direction recompiled');
  }

  const docsBefore = new Set((previous.docs ?? []).map((entry) => entry.id));
  const docsAfter = (next.docs ?? []).filter((entry) => !docsBefore.has(entry.id));
  docsAfter.slice(0, 2).forEach((entry) => changes.push(`+doc ${entry.title}`));

  return changes.slice(0, 8);
}

function usableSnapshot(value: unknown): value is ProjectSnapshot {
  const snapshot = value as ProjectSnapshot | null;
  return Boolean(
    snapshot &&
      snapshot.v === 1 &&
      typeof snapshot.idea === 'string' &&
      snapshot.spec &&
      Array.isArray(snapshot.spec.items) &&
      snapshot.spec.items.length > 0,
  );
}

export function loadHistory(): CommitEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Partial<CommitEntry>>;
    if (!Array.isArray(parsed)) return [];
    const usable = parsed.filter(
      (entry): entry is Partial<CommitEntry> => Boolean(entry && usableSnapshot(entry.snapshot as ProjectSnapshot) && typeof entry.message === 'string'),
    );
    // Entries written before parent links existed have no "parent" key — chain
    // them newest → oldest so an old flat list renders as one straight tree.
    const legacy = usable.some((entry) => !('parent' in entry));
    const entries: CommitEntry[] = usable
      .map((entry) => ({
        id: typeof entry.id === 'string' ? entry.id : makeCommitId(entry.message as string, entry.time ?? Date.now()),
        message: entry.message as string,
        time: typeof entry.time === 'number' ? entry.time : Date.now(),
        author: typeof entry.author === 'string' ? entry.author : 'TarasKit AI',
        changes: Array.isArray(entry.changes) ? entry.changes.filter((item): item is string => typeof item === 'string') : [],
        snapshot: entry.snapshot as ProjectSnapshot,
        parent: typeof entry.parent === 'string' ? entry.parent : null,
        branch: typeof entry.branch === 'string' ? entry.branch : 'main',
      }))
      .slice(0, MAX_COMMITS);
    if (legacy) {
      entries.forEach((entry, index) => {
        entry.parent = index < entries.length - 1 ? entries[index + 1].id : null;
      });
    }
    return entries;
  } catch {
    return [];
  }
}

/* --------------------------------------------------------------------------
   Git graph layout: lanes, active path, roots and tips
   -------------------------------------------------------------------------- */

export interface GraphRow {
  commit: CommitEntry;
  lane: number;
  isHead: boolean;
  onActivePath: boolean;
  isRoot: boolean;
  isTip: boolean;
}

export interface GitGraph {
  rows: GraphRow[];
  laneCount: number;
  /** parent id → child ids (children of the same parent get separate lanes) */
  edges: { from: string; to: string; fromLane: number; toLane: number; active: boolean }[];
}

export function buildGraph(commits: CommitEntry[]): GitGraph {
  const byId = new Map(commits.map((entry) => [entry.id, entry]));
  const childrenOf = new Map<string, string[]>();
  commits.forEach((entry) => {
    if (entry.parent && byId.has(entry.parent)) {
      const list = childrenOf.get(entry.parent) ?? [];
      list.push(entry.id);
      childrenOf.set(entry.parent, list);
    }
  });

  // Active path: head (newest) back to its root.
  const head = commits[0];
  const activePath = new Set<string>();
  if (head) {
    let cursor: CommitEntry | undefined = head;
    while (cursor) {
      activePath.add(cursor.id);
      cursor = cursor.parent ? byId.get(cursor.parent) : undefined;
    }
  }

  // Lanes: oldest first. First child keeps the parent's lane, later children
  // (and extra roots) claim fresh lanes — that is what makes branches visible.
  const lane = new Map<string, number>();
  const claimed = new Set<string>();
  let nextLane = 0;
  const ordered = [...commits].reverse();
  ordered.forEach((entry) => {
    const parent = entry.parent ? byId.get(entry.parent) : undefined;
    if (!parent) {
      lane.set(entry.id, nextLane);
      nextLane += 1;
      return;
    }
    if (!claimed.has(parent.id)) {
      claimed.add(parent.id);
      lane.set(entry.id, lane.get(parent.id) ?? 0);
    } else {
      lane.set(entry.id, nextLane);
      nextLane += 1;
    }
  });

  const rows: GraphRow[] = commits.map((entry) => ({
    commit: entry,
    lane: lane.get(entry.id) ?? 0,
    isHead: head?.id === entry.id,
    onActivePath: activePath.has(entry.id),
    isRoot: !entry.parent || !byId.has(entry.parent),
    isTip: !childrenOf.has(entry.id),
  }));

  const edges = commits
    .filter((entry) => entry.parent && byId.has(entry.parent))
    .map((entry) => ({
      from: entry.id,
      to: entry.parent as string,
      fromLane: lane.get(entry.id) ?? 0,
      toLane: lane.get(entry.parent as string) ?? 0,
      active: activePath.has(entry.id) && activePath.has(entry.parent as string),
    }));

  return { rows, laneCount: Math.max(1, nextLane), edges };
}

/* --------------------------------------------------------------------------
   Scripted git command line
   -------------------------------------------------------------------------- */

export type GitAction =
  | { type: 'commit'; message: string }
  | { type: 'checkout'; id: string }
  | { type: 'branch'; name: string };

export interface GitResult {
  lines: string[];
  action?: GitAction;
}

const GIT_HELP: string[] = [
  'commands: commit -m <msg> · checkout <hash> · branch [name] · switch -c <name> · log · status · help',
];

export function runGitCommand(
  input: string,
  context: { commits: CommitEntry[]; branch: string },
): GitResult {
  const raw = input.trim().replace(/^git\s+/, '');
  if (!raw) return { lines: [] };
  const [verb, ...rest] = raw.split(/\s+/);
  const commits = context.commits;
  const head = commits[0];

  switch (verb) {
    case 'commit': {
      const match = raw.match(/^commit\s+(?:-m\s+)?["'](.+)["']$/);
      const message = match ? match[1].trim() : rest.filter((token) => token !== '-m').join(' ').trim();
      if (!message) return { lines: ['usage: git commit -m "message"'] };
      return { lines: [`[${context.branch} ${head?.id ?? '—'}] committed`], action: { type: 'commit', message } };
    }
    case 'checkout':
    case 'restore':
    case 'switch': {
      if (verb === 'switch' && rest[0] === '-c') {
        const name = rest[1];
        if (!name) return { lines: ['usage: git switch -c <name>'] };
        return { lines: [`switched to new branch '${name}'`], action: { type: 'branch', name } };
      }
      const target = (rest[0] ?? '').replace(/~\d*$/, '');
      if (!target) return { lines: [`usage: git ${verb} <hash>`] };
      const matches = commits.filter((entry) => entry.id === target || (target.length >= 3 && entry.id.startsWith(target)));
      if (matches.length === 0) return { lines: [`error: no commit matches '${target}'`] };
      if (matches.length > 1) return { lines: [`error: '${target}' is ambiguous (${matches.length} matches)`] };
      return { lines: [`restored ${matches[0].id} — ${matches[0].message}`], action: { type: 'checkout', id: matches[0].id } };
    }
    case 'branch': {
      const name = rest[0];
      if (name) {
        if (!/^[\w.-]+$/.test(name)) return { lines: ['error: branch names are letters, digits, ".", "-" and "_"'] };
        return { lines: [`branch '${name}' created at ${head?.id ?? '—'}`], action: { type: 'branch', name } };
      }
      const current = context.branch;
      const names = [...new Set(commits.map((entry) => entry.branch))];
      return {
        lines: names
          .sort((a, b) => (a === current ? -1 : b === current ? 1 : 0))
          .map((entry) => `${entry === current ? '*' : ' '} ${entry}`),
      };
    }
    case 'log': {
      if (!commits.length) return { lines: ['no commits yet'] };
      return {
        lines: commits.map(
          (entry) => `${entry.id} ${entry.message}${entry === head ? '  ← HEAD' : ''}`,
        ),
      };
    }
    case 'status': {
      return {
        lines: [
          `On branch ${context.branch}`,
          `HEAD ${head ? head.id : '—'} · ${commits.length} commits`,
          'working tree clean — every AI change is auto-committed',
        ],
      };
    }
    case 'help':
      return { lines: GIT_HELP };
    default:
      return { lines: [`git: '${verb}' is not a command`, ...GIT_HELP] };
  }
}


export function persistHistory(history: CommitEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_COMMITS)));
  } catch {
    // History is a convenience; never let storage quota break the studio.
  }
}

export function formatCommitTime(time: number): string {
  const date = new Date(time);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const hhmm = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  if (sameDay) return hhmm;
  const month = date.toLocaleString('en-US', { month: 'short' });
  return `${month} ${date.getDate()}, ${hhmm}`;
}
