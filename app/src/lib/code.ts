/** App-code generation state shared by the studio and the local orchestrator. */

export type CodeStatus = 'none' | 'generating' | 'ready' | 'stale' | 'error';

export interface CodeFileInfo {
  path: string;
  size: number;
}

export interface CodeFile extends CodeFileInfo {
  content?: string;
}

/** Where a block is implemented inside the generated app files. */
export interface CodeBlockLocation {
  file: string;
  start: number;
  end: number;
  symbol?: string;
}

export interface CodeManifest {
  status: 'none' | 'generating' | 'ready' | 'error';
  generatedAt?: number;
  /** Fingerprint of the blueprint the code was generated from. */
  contractHash?: string;
  designId?: string;
  agent?: string;
  files: CodeFileInfo[];
  /** Block id → locations across generated files (metadata only; app is still scaffolded as one project). */
  blockMap?: Record<string, CodeBlockLocation[]>;
  /** Model node key ("entity:tasks", "flow:create_task", …) → code locations, derived from blockMap. */
  modelMap?: Record<string, CodeBlockLocation[]>;
  /** Files not mapped to any block and not project-level docs/config (should be empty). */
  orphanFiles?: string[];
  message?: string;
  /** Content fingerprint of app/ at the last aligned snapshot (baseline for code-drift detection). */
  appHash?: string;
  /** Per-file content hashes at the last aligned snapshot, used to list drifted files. */
  baselineFiles?: Record<string, string>;
  /** Files changed in app/ since the aligned snapshot without a matching blueprint change. */
  codeOnlyEdits?: string[];
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) out[key] = canonical(source[key]);
    return out;
  }
  if (typeof value === 'string' && HEX_COLOR.test(value)) return value.toLowerCase();
  return value;
}

/** The parts of the contract that shape generated app code. */
export function codeRelevantContract(contract: unknown): unknown {
  const source = (contract ?? {}) as {
    app?: unknown;
    blocks?: unknown;
    tuning?: unknown;
    design?: { designId?: unknown; hints?: unknown; directions?: unknown };
    config?: { key?: unknown; provider?: unknown; env?: unknown }[];
    tests?: unknown;
  };
  return {
    app: source.app ?? null,
    blocks: source.blocks ?? null,
    tuning: source.tuning ?? null,
    design: {
      designId: source.design?.designId ?? null,
      hints: source.design?.hints ?? null,
      directions: source.design?.directions ?? [],
    },
    config: Array.isArray(source.config)
      ? source.config.map((item) => ({ key: item?.key, provider: item?.provider, env: item?.env }))
      : [],
    tests: source.tests ?? null,
  };
}

/** Stable fingerprint of the blueprint (used to detect stale generated code). */
export function contractFingerprint(contract: unknown): string {
  const text = JSON.stringify(canonical(codeRelevantContract(contract)));
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

/* ------------------------------------------------------------------ */
/* Change summary — what moved since the last aligned code             */
/* ------------------------------------------------------------------ */

export interface ContractChangeSummary {
  changed: boolean;
  /** Human/agent-readable change lines, focused on what shapes generated code. */
  lines: string[];
  /** Machine-ish areas: "design", "app.headline", "blocks.backend", "config.DATABASE_URL"… */
  areas: string[];
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null));
}

function short(value: unknown, max = 70): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) return '(none)';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Compares the contract at the last aligned code against the current contract and
 * returns only the areas that changed — injected into /code and Co-op so agents
 * don't re-read the whole project for a small change.
 */
export function summarizeContractChanges(previous: unknown, current: unknown): ContractChangeSummary {
  const lines: string[] = [];
  const areas: string[] = [];
  if (!previous || typeof previous !== 'object') {
    return { changed: true, lines: ['No previously aligned code — first scaffold.'], areas: ['all'] };
  }
  const prev = previous as Record<string, any>;
  const curr = (current ?? {}) as Record<string, any>;
  const push = (area: string, line: string) => {
    if (!areas.includes(area)) areas.push(area);
    lines.push(line);
  };

  /* app */
  const prevApp = prev.app ?? {};
  const currApp = curr.app ?? {};
  for (const key of new Set([...Object.keys(prevApp), ...Object.keys(currApp)])) {
    if (same(prevApp[key], currApp[key])) continue;
    const before = prevApp[key];
    const after = currApp[key];
    if (typeof before === 'string' || typeof after === 'string' || typeof before === 'number' || typeof after === 'number') {
      push(`app.${key}`, `app.${key}: ${short(before)} → ${short(after)}`);
    } else if (Array.isArray(before) || Array.isArray(after)) {
      const listBefore = Array.isArray(before) ? before : [];
      const listAfter = Array.isArray(after) ? after : [];
      const keyOf = (entry: any) => String(entry?.id ?? entry?.title ?? JSON.stringify(entry));
      const mapBefore = new Map(listBefore.map((entry: any) => [keyOf(entry), entry]));
      const mapAfter = new Map(listAfter.map((entry: any) => [keyOf(entry), entry]));
      const added = [...mapAfter.keys()].filter((id) => !mapBefore.has(id));
      const removed = [...mapBefore.keys()].filter((id) => !mapAfter.has(id));
      const changed = [...mapAfter.keys()].filter((id) => mapBefore.has(id) && !same(mapBefore.get(id), mapAfter.get(id)));
      const parts = [
        ...(added.length ? [`added ${added.slice(0, 4).join(', ')}`] : []),
        ...(removed.length ? [`removed ${removed.slice(0, 4).join(', ')}`] : []),
        ...(changed.length ? [`changed ${changed.slice(0, 4).join(', ')}`] : []),
      ];
      push(`app.${key}`, `app.${key} (${listBefore.length} → ${listAfter.length}): ${parts.join('; ') || 'content changed'}`);
    } else {
      const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
      const changedKeys = [...keys].filter((sub) => !same((before ?? {})[sub], (after ?? {})[sub]));
      push(`app.${key}`, `app.${key}: ${changedKeys.length ? changedKeys.join(', ') : 'changed'} changed`);
    }
  }

  /* blocks */
  const prevBlocks = prev.blocks ?? {};
  const currBlocks = curr.blocks ?? {};
  const prevCustom = new Map((prevBlocks.custom ?? []).map((block: any) => [block.id, block]));
  const currCustom = new Map((currBlocks.custom ?? []).map((block: any) => [block.id, block]));
  for (const id of new Set([...prevCustom.keys(), ...currCustom.keys()])) {
    const before = prevCustom.get(id);
    const after = currCustom.get(id);
    if (!before && after) {
      push(`blocks.${id}`, `block ${id} added (${(after as any).kind})`);
    } else if (before && !after) {
      push(`blocks.${id}`, `block ${id} removed`);
    } else if (before && after && !same(before, after)) {
      const keys = new Set([...Object.keys(before as object), ...Object.keys(after as object)]);
      const changed = [...keys].filter((key) => !same((before as any)[key], (after as any)[key]));
      const detail = changed
        .slice(0, 5)
        .map((key) => {
          const a = (before as any)[key];
          const b = (after as any)[key];
          if (key === 'runtime' || key === 'hosting' || key === 'role' || key === 'label' || key === 'parent') {
            return `${key} ${short(a, 30)} → ${short(b, 30)}`;
          }
          return key;
        })
        .join('; ');
      push(`blocks.${id}`, `block ${id} changed: ${detail}`);
    }
  }
  const prevOverrides = prevBlocks.overrides ?? {};
  const currOverrides = currBlocks.overrides ?? {};
  for (const id of new Set([...Object.keys(prevOverrides), ...Object.keys(currOverrides)])) {
    if (!same(prevOverrides[id], currOverrides[id])) push(`blocks.${id}`, `block ${id} override changed`);
  }
  const prevEnabled = prevBlocks.enabled ?? {};
  const currEnabled = currBlocks.enabled ?? {};
  for (const key of new Set([...Object.keys(prevEnabled), ...Object.keys(currEnabled)])) {
    const was = Boolean(prevEnabled[key]);
    const is = Boolean(currEnabled[key]);
    if (was !== is) push(`blocks.${key}`, `modifier/interface ${key} ${is ? 'enabled' : 'disabled'}`);
  }
  const prevRemoved = new Set<string>(prevBlocks.removed ?? []);
  const currRemoved = new Set<string>(currBlocks.removed ?? []);
  for (const id of new Set([...prevRemoved, ...currRemoved])) {
    if (prevRemoved.has(id) !== currRemoved.has(id)) {
      push(`blocks.${id}`, `block ${id} ${currRemoved.has(id) ? 'removed from closure' : 'restored to closure'}`);
    }
  }
  const edgeKey = (edge: any) => `${edge?.from}->${edge?.to}`;
  const prevEdges = new Map((prevBlocks.connections ?? []).map((edge: any) => [edgeKey(edge), edge]));
  const currEdges = new Map((currBlocks.connections ?? []).map((edge: any) => [edgeKey(edge), edge]));
  for (const key of new Set([...prevEdges.keys(), ...currEdges.keys()])) {
    const before = prevEdges.get(key);
    const after = currEdges.get(key);
    if (!before && after) push('blocks.connections', `connection added: ${key}${(after as any).protocol ? ` (${(after as any).protocol})` : ''}`);
    else if (before && !after) push('blocks.connections', `connection removed: ${key}`);
    else if (before && after && !same(before, after)) push('blocks.connections', `connection changed: ${key}`);
  }
  const prevConstraints = new Set<string>(prevBlocks.constraints ?? []);
  const currConstraints = new Set<string>(currBlocks.constraints ?? []);
  for (const text of new Set([...prevConstraints, ...currConstraints])) {
    if (!prevConstraints.has(text)) push('blocks.constraints', `constraint added: ${short(text)}`);
    else if (!currConstraints.has(text)) push('blocks.constraints', `constraint removed: ${short(text)}`);
  }

  /* app model (entities / flows / views / roles / jobs / integrations) */
  const prevModel = prevBlocks.model ?? {};
  const currModel = currBlocks.model ?? {};
  for (const section of ['entities', 'flows', 'views', 'roles', 'jobs', 'integrations'] as const) {
    const beforeList = Array.isArray(prevModel[section]) ? prevModel[section] : [];
    const afterList = Array.isArray(currModel[section]) ? currModel[section] : [];
    const beforeMap = new Map(beforeList.map((entry: any) => [String(entry?.id ?? ''), entry]));
    const afterMap = new Map(afterList.map((entry: any) => [String(entry?.id ?? ''), entry]));
    for (const id of new Set([...beforeMap.keys(), ...afterMap.keys()])) {
      if (!id) continue;
      const before = beforeMap.get(id);
      const after = afterMap.get(id);
      if (!before && after) {
        push(`model.${section}`, `${section.slice(0, -1)} ${short(id)} added`);
      } else if (before && !after) {
        push(`model.${section}`, `${section.slice(0, -1)} ${short(id)} removed`);
      } else if (before && after && !same(before, after)) {
        const changed = new Set([...Object.keys(before as object), ...Object.keys(after as object)]);
        const detail = [...changed]
          .filter((key) => !same((before as any)[key], (after as any)[key]))
          .slice(0, 5)
          .join(', ');
        push(`model.${section}`, `${section.slice(0, -1)} ${short(id)} changed${detail ? `: ${detail}` : ''}`);
      }
    }
  }

  /* design */
  const prevDesign = prev.design ?? {};
  const currDesign = curr.design ?? {};
  if (!same(prevDesign.designId, currDesign.designId)) {
    push('design', `design.designId: ${short(prevDesign.designId)} → ${short(currDesign.designId)}`);
  }
  for (const key of new Set([...Object.keys(prevDesign.hints ?? {}), ...Object.keys(currDesign.hints ?? {})])) {
    if (!same(prevDesign.hints?.[key], currDesign.hints?.[key])) push(`design.hints.${key}`, `design.hints.${key} changed`);
  }
  const prevDirections = new Map((prevDesign.directions ?? []).map((entry: any) => [entry?.id, entry]));
  const currDirections = new Map((currDesign.directions ?? []).map((entry: any) => [entry?.id, entry]));
  for (const id of new Set([...prevDirections.keys(), ...currDirections.keys()])) {
    const before = prevDirections.get(id);
    const after = currDirections.get(id);
    if (!before && after) push('design', `design direction ${short(id)} added`);
    else if (before && !after) push('design', `design direction ${short(id)} removed`);
    else if (before && after && !same(before, after)) {
      const changed = Object.keys(after as object).filter((key) => !same((before as any)[key], (after as any)[key]));
      push('design', `design direction ${short(id)} changed: ${changed.slice(0, 6).join(', ')}`);
    }
  }
  if (!same(prevDesign.references, currDesign.references)) push('design', 'design.references changed');

  /* tuning */
  for (const key of new Set([...Object.keys(prev.tuning ?? {}), ...Object.keys(curr.tuning ?? {})])) {
    if (!same(prev.tuning?.[key], curr.tuning?.[key])) {
      push(`tuning.${key}`, `tuning.${key}: ${short(prev.tuning?.[key])} → ${short(curr.tuning?.[key])}`);
    }
  }

  /* config */
  const keyOfConfig = (item: any) => String(item?.key ?? item?.id ?? '');
  const prevConfig = new Map((prev.config ?? []).map((item: any) => [keyOfConfig(item), item]));
  const currConfig = new Map((curr.config ?? []).map((item: any) => [keyOfConfig(item), item]));
  for (const key of new Set([...prevConfig.keys(), ...currConfig.keys()])) {
    const before = prevConfig.get(key);
    const after = currConfig.get(key);
    if (!before && after) push(`config.${key}`, `config ${key} added`);
    else if (before && !after) push(`config.${key}`, `config ${key} removed`);
    else if (before && after && !same(before, after)) {
      push(`config.${key}`, `config ${key} changed (${short((before as any).provider)} → ${short((after as any).provider)})`);
    }
  }

  /* tests */
  const prevTests = new Map((prev.tests?.cases ?? []).map((entry: any) => [entry?.id, entry]));
  const currTests = new Map((curr.tests?.cases ?? []).map((entry: any) => [entry?.id, entry]));
  for (const id of new Set([...prevTests.keys(), ...currTests.keys()])) {
    if (!prevTests.has(id)) push('tests', `test ${short(id)} added`);
    else if (!currTests.has(id)) push('tests', `test ${short(id)} removed`);
    else if (!same(prevTests.get(id), currTests.get(id))) push('tests', `test ${short(id)} changed`);
  }
  if (!same(prev.tests?.runMode, curr.tests?.runMode)) {
    push('tests', `tests.runMode: ${short(prev.tests?.runMode)} → ${short(curr.tests?.runMode)}`);
  }

  return { changed: lines.length > 0, lines, areas };
}
