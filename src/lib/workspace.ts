import { DEFAULT_SLIDERS } from '../data/config';
import { normalizeDesignDirections, normalizeDesignId, SCRIPTED_DESIGN_IDS } from './designs';
import { normalizeModel } from './model';
import type {
  Attachment,
  BlockKey,
  BlockOverride,
  CommitEntry,
  ConfigItem,
  CustomBlock,
  DesignHints,
  OptionalMap,
  ProjectSnapshot,
  Sliders,
  TestCase,
  TestRunMode,
} from '../types';

function normalizeHints(value: unknown): DesignHints {
  const raw = (value ?? {}) as Partial<DesignHints>;
  const color = (input: unknown): string | null =>
    typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input) ? input.toLowerCase() : null;
  return {
    accent: color(raw.accent),
    background: color(raw.background),
    text: color(raw.text),
    surface: color(raw.surface),
    inspiration: Array.isArray(raw.inspiration)
      ? raw.inspiration.filter((entry): entry is string => typeof entry === 'string').slice(0, 5)
      : [],
  };
}

function normalizeSliders(value: unknown): Sliders {
  const raw = (value ?? {}) as Partial<Sliders>;
  const keys = Object.keys(DEFAULT_SLIDERS) as (keyof Sliders)[];
  return Object.fromEntries(
    keys.map((key) => {
      const numeric = Number(raw[key]);
      return [key, Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : DEFAULT_SLIDERS[key]];
    }),
  ) as Sliders;
}

/** Build a studio snapshot from a workspace contract (externally created project or external commit). */
export function snapshotFromContract(projectId: string, raw: unknown): ProjectSnapshot | null {
  const contract = raw as any;
  if (!contract || typeof contract !== 'object') return null;
  const app = contract.app;
  const brief = contract.brief;
  if (!app || typeof app !== 'object' || !Array.isArray(app.items) || app.items.length === 0) return null;
  const directions = normalizeDesignDirections(contract.design?.directions);
  const pool = directions.length ? directions : SCRIPTED_DESIGN_IDS.map((id) => ({ id }));
  const enabled: OptionalMap = {};
  for (const [key, entry] of Object.entries(contract.blocks?.enabled ?? {})) {
    if (entry) enabled[key] = { source: (entry as { source?: string }).source === 'auto' ? 'auto' : 'manual' };
  }
  const count = Number(brief?.directionCount);
  const optionCount = Number.isInteger(count) ? Math.max(0, Math.min(5, count)) : 3;
  const runMode: TestRunMode =
    contract.tests?.runMode === 'deploy' || contract.tests?.runMode === 'both' ? contract.tests.runMode : 'demand';
  const contractTitle =
    typeof brief?.name === 'string' && brief.name.trim()
      ? brief.name.trim()
      : typeof app.title === 'string' && app.title.trim()
        ? app.title.trim()
        : projectId;
  return {
    v: 1,
    projectId,
    idea: String(brief?.idea ?? ''),
    problem: String(brief?.problem ?? ''),
    audience: String(brief?.audience ?? ''),
    optionCount,
    selectedOptionId: 'coop',
    compiledIdea: String(brief?.idea ?? ''),
    spec: { ...app, title: contractTitle },
    designId: normalizeDesignId(contract.design?.designId, pool),
    hints: normalizeHints(contract.design?.hints),
    designDirections: directions,
    config: Array.isArray(contract.config) ? (contract.config as ConfigItem[]) : [],
    briefCommitted: true,
    setupStatus: Array.isArray(app.tags) && app.tags.includes('draft') ? 'none' : 'ready',
    tests: Array.isArray(contract.tests?.cases) ? (contract.tests.cases as TestCase[]) : [],
    testRunMode: runMode,
    docs: [],
    attachments: Array.isArray(contract.context?.attachments) ? (contract.context.attachments as Attachment[]) : [],
    sliders: normalizeSliders(contract.tuning),
    optional: enabled,
    dismissed: [],
    removedCore: Array.isArray(contract.blocks?.removed) ? (contract.blocks.removed as BlockKey[]) : [],
    customBlocks: Array.isArray(contract.blocks?.custom) ? (contract.blocks.custom as CustomBlock[]) : [],
    blockOverrides: (contract.blocks?.overrides ?? {}) as Record<string, BlockOverride>,
    connections: Array.isArray(contract.blocks?.connections) ? contract.blocks.connections : [],
    constraints: Array.isArray(contract.blocks?.constraints)
      ? contract.blocks.constraints.filter((entry: unknown): entry is string => typeof entry === 'string')
      : [],
    model: normalizeModel(contract.blocks?.model),
    links: Array.isArray(contract.context?.links)
      ? contract.context.links.filter((link: unknown): link is string => typeof link === 'string')
      : [],
    revision: 1,
  };
}

/** Convert a workspace history entry (Studio snapshot or agent contract commit) into a studio CommitEntry. */
export function commitEntryFromWorkspace(projectId: string, raw: unknown): CommitEntry | null {
  const entry = raw as any;
  if (!entry || typeof entry !== 'object' || typeof entry.message !== 'string') return null;
  let snapshot: ProjectSnapshot | null = null;
  if (entry.snapshot && entry.snapshot.v === 1 && entry.snapshot.spec) {
    snapshot = entry.snapshot as ProjectSnapshot;
  } else if (entry.contract) {
    snapshot = snapshotFromContract(projectId, entry.contract);
  }
  if (!snapshot) return null;
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : `ws-${Date.now()}`,
    message: entry.message,
    time: typeof entry.time === 'number' ? entry.time : Date.now(),
    author: typeof entry.author === 'string' ? entry.author : 'Agent',
    changes: Array.isArray(entry.changes)
      ? entry.changes.filter((change: unknown): change is string => typeof change === 'string')
      : ['snapshot saved'],
    snapshot,
    parent: typeof entry.parent === 'string' ? entry.parent : null,
    branch: typeof entry.branch === 'string' ? entry.branch : 'main',
  };
}
