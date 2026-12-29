import type { ContractChangeSummary } from './code';
import { runtimeConfigKeys } from './strategy';
import type { BlockKey, CompiledProgram, TestCase } from '../types';

export interface MisalignmentBlock {
  id: BlockKey;
  name: string;
  kind: string;
  areas: string[];
}

export interface MisalignmentView {
  lines: string[];
  areas: string[];
  blocks: MisalignmentBlock[];
}

const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;

function presentBlockIds(program: CompiledProgram): Set<BlockKey> {
  return new Set(program.blocks.map((block) => block.id));
}

function blocksForArea(area: string, program: CompiledProgram, tests: TestCase[]): BlockKey[] {
  const present = presentBlockIds(program);
  const pick = (ids: BlockKey[]) => ids.filter((id) => present.has(id));
  const byKind = (kind: string) => program.blocks.filter((block) => block.kind === kind).map((block) => block.id);
  const humanInterfaces = program.blocks
    .filter((block) => block.kind === 'interface' && (block.audience === 'human' || block.id === 'ui' || /frontend|web/i.test(block.id)))
    .map((block) => block.id);
  const all = program.blocks.map((block) => block.id);

  if (area === 'all') return all;
  if (area.startsWith('blocks.')) {
    const key = area.slice('blocks.'.length);
    if (key === 'connections' || key === 'constraints') {
      const ids = program.connections.flatMap((connection) => [rootOf(connection.from), rootOf(connection.to)]);
      return pick([...new Set(ids)] as BlockKey[]).length ? pick([...new Set(ids)] as BlockKey[]) : all;
    }
    return present.has(key as BlockKey) ? [key as BlockKey] : [];
  }
  if (area === 'model.entities') {
    const attached = program.blocks.filter((block) => block.entities?.length).map((block) => block.id);
    return pick(attached.length ? attached : byKind('store'));
  }
  if (area === 'model.flows' || area === 'model.integrations') {
    const attached = program.blocks.filter((block) => block.flows?.length || block.integrations?.length).map((block) => block.id);
    return pick(attached.length ? attached : byKind('processor'));
  }
  if (area === 'model.views') return pick(humanInterfaces);
  if (area === 'model.roles') {
    const attached = program.blocks.filter((block) => block.roles?.length).map((block) => block.id);
    return pick(attached.length ? attached : byKind('modifier'));
  }
  if (area === 'model.jobs') {
    const attached = program.blocks.filter((block) => block.jobs?.length).map((block) => block.id);
    return pick(attached.length ? attached : byKind('modifier'));
  }
  if (area.startsWith('app.')) {
    const key = area.slice('app.'.length);
    if (key === 'storage') return pick(byKind('store').length ? byKind('store') : ['storage' as BlockKey]);
    if (key === 'processing') return pick(byKind('processor').length ? byKind('processor') : ['processing' as BlockKey]);
    if (key === 'io') {
      const io = program.blocks.filter((block) => block.audience === 'message' || block.id === 'io').map((block) => block.id);
      return pick(io.length ? io : byKind('processor'));
    }
    if (key === 'output') {
      const out = program.blocks.filter((block) => block.id === 'output' || block.kind === 'processor').map((block) => block.id);
      return pick(out);
    }
    return pick(humanInterfaces.length ? humanInterfaces : byKind('interface'));
  }
  if (area === 'design' || area.startsWith('design.')) {
    return pick(humanInterfaces.length ? humanInterfaces : byKind('interface'));
  }
  if (area.startsWith('tuning.')) return all;
  if (area.startsWith('config.')) {
    const key = area.slice('config.'.length).toUpperCase();
    const byConfig = program.blocks
      .filter((block) => block.custom && runtimeConfigKeys(block).includes(key))
      .map((block) => block.id);
    if (byConfig.length) return pick(byConfig);
    if (key === 'DATABASE_URL' || key === 'D1_DATABASE_ID') return pick(byKind('store'));
    if (key === 'PUBLIC_API_URL') return pick(humanInterfaces);
    if (key === 'KV_NAMESPACE_ID') return pick(program.blocks.filter((block) => /cache/i.test(block.id)).map((block) => block.id));
    if (key === 'QUEUE_ID') return pick(program.blocks.filter((block) => /queue/i.test(block.id)).map((block) => block.id));
    if (key === 'RESEND_API_KEY' || key === 'MAIL_FROM_ADDRESS') {
      const io = program.blocks.filter((block) => block.audience === 'message' || block.id === 'io').map((block) => block.id);
      return pick(io.length ? io : byKind('processor'));
    }
    return pick(byKind('processor'));
  }
  if (area === 'tests') {
    const ids = new Set<BlockKey>();
    for (const test of tests) {
      if (test.target !== 'program' && present.has(test.target)) ids.add(test.target);
    }
    return [...ids];
  }
  return [];
}

/** Build the developer-facing “what changed / which blocks are impacted” view for stale code. */
export function buildMisalignmentView(
  summary: ContractChangeSummary | null | undefined,
  program: CompiledProgram,
  tests: TestCase[] = [],
): MisalignmentView | null {
  if (!summary || !summary.changed) return null;
  const blocks = new Map<BlockKey, MisalignmentBlock>();
  const add = (blockId: BlockKey, area: string) => {
    const block = program.blocks.find((entry) => entry.id === blockId);
    if (!block) return;
    const existing = blocks.get(blockId);
    if (existing) {
      if (!existing.areas.includes(area)) existing.areas.push(area);
    } else {
      blocks.set(blockId, { id: blockId, name: block.name, kind: block.kind, areas: [area] });
    }
  };
  summary.areas.forEach((area) => {
    blocksForArea(area, program, tests).forEach((blockId) => add(blockId, area));
  });
  return {
    lines: summary.lines.slice(0, 40),
    areas: summary.areas,
    blocks: [...blocks.values()],
  };
}
