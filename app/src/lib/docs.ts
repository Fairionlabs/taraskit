import type { DesignTheme } from './designs';
import type { AppDoc, AppDocKind, BlockDef, CompiledProgram, ConfigItem, DesignHints, ResearchOption, ResearchResult, TestCase, TestRunMode } from '../types';

const MAX_DOCS = 60;

function doc(kind: AppDocKind, title: string, summary: string, content: string, tags: string[]): AppDoc {
  return {
    id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    title,
    time: Date.now(),
    summary,
    content,
    tags,
  };
}

function bullet(items: string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}

export function createResearchDoc(research: ResearchResult): AppDoc {
  const summary =
    research.optionCount === 0
      ? `Compiled straight from the brief for ${research.audience}`
      : `${research.optionCount} directions drafted for ${research.audience}`;
  const content = [
    `## Brief`,
    bullet([
      `Idea: ${research.idea}`,
      `Problem: ${research.problem || 'not specified'}`,
      `Audience: ${research.audience}`,
    ]),
    '',
    '## Research findings',
    bullet(research.insights),
    '',
    '## Directions',
    research.options
      .map((option, index) => `${index + 1}. **${option.title}** — ${option.angle}`)
      .join('\n'),
    '',
    '## Pitches',
    research.options.map((option) => `**${option.title}**: ${option.pitch}`).join('\n\n'),
  ].join('\n');
  return doc('research', `Research — ${research.audience}`, summary, content, [
    'research',
    research.optionCount === 0 ? 'direct compile' : `${research.optionCount} directions`,
  ]);
}

export function createDecisionDoc(option: ResearchOption): AppDoc {
  const summary = `Direction: ${option.title} (${option.angle})`;
  const content = [
    `## Compiles to`,
    bullet([
      `App: ${option.spec.title}`,
      `${option.spec.items.length} options, ${option.spec.fields.length} form fields`,
      `Store: ${option.spec.storage.collection} (${option.spec.storage.label})`,
      `Outbound: ${option.spec.io.outbound}`,
      `Modifiers: ${option.boosters.length ? option.boosters.join(', ') : 'none forced'}`,
    ]),
    '',
    '## Why this direction',
    option.pitch,
    '',
    '## Highlights',
    bullet(option.highlights),
  ].join('\n');
  return doc('decision', `Decision — ${option.title}`, summary, content, ['decision', option.badge, ...option.spec.tags.slice(0, 2)]);
}

export function createStrategyDoc(program: CompiledProgram): AppDoc {
  const strategy = program.strategy;
  const summary = `${strategy.decisions[0]?.value ?? 'Modular monolith'} · ${strategy.decisions[1]?.value ?? 'Single Postgres'} · ${strategy.decisions[2]?.value ?? 'Request logs'}`;
  const content = [
    `## Decisions`,
    bullet([
      `Architecture: ${strategy.decisions[0]?.value ?? 'Modular monolith'} — ${strategy.decisions[0]?.detail ?? ''}`,
      `Data: ${strategy.decisions[1]?.value ?? 'Single Postgres'} — ${strategy.decisions[1]?.detail ?? ''}`,
      `Telemetry: ${strategy.decisions[2]?.value ?? 'Request logs'} — ${strategy.decisions[2]?.detail ?? ''}`,
    ]),
    '',
    '## Targets',
    bullet([
      `p95 latency ${strategy.slos.latency}`,
      `Availability ${strategy.slos.availability}`,
      `Throughput ${strategy.slos.throughput}`,
      `Recovery ${strategy.slos.recovery}`,
    ]),
    '',
    '## Trade-offs accepted',
    bullet(strategy.tradeoffs),
  ].join('\n');
  return doc('strategy', `Strategy — ${strategy.name}`, summary, content, ['strategy', strategy.target]);
}

export function createDesignDoc(design: DesignTheme, hints: DesignHints): AppDoc {
  const summary = `${design.name} — ${design.essence}`;
  const content = [
    '## Concept',
    design.essence,
    '',
    '## Visual system',
    bullet([
      `Layout ${design.layout} · density ${design.density ?? 'airy'} · radius ${design.radius} · display ${design.display}`,
      ...(design.cueFrom ? [`Reference cue ${design.cueFrom}`] : []),
      ...(design.references?.length ? design.references.map((note) => `Reference ${note}`) : []),
    ]),
    '',
    '## Palette',
    bullet([
      `Background ${design.bg}`,
      `Surface ${design.card}`,
      `Text ${design.ink}`,
      `Accent ${design.accent}`,
    ]),
    '',
    '## Hints',
    bullet([
      `Accent ${hints.accent ?? 'auto'}`,
      `Background ${hints.background ?? 'auto'}`,
      `Text ${hints.text ?? 'auto'}`,
      `Surface ${hints.surface ?? 'auto'}`,
      `Inspiration ${hints.inspiration.length ? hints.inspiration.join(', ') : 'none yet'}`,
    ]),
  ].join('\n');
  return doc('design', `Design — ${design.name}`, summary, content, ['design', design.layout, design.radius]);
}

export function createConfigDoc(action: 'add' | 'update' | 'remove', item: ConfigItem): AppDoc {
  const summary = `${action} ${item.key} (${item.provider})`;
  const content = [
    `## Shape`,
    bullet([
      `Key: ${item.key}`,
      `Provider: ${item.provider}`,
      `Env: ${item.env}`,
      `Purpose: ${item.note || 'not specified'}`,
    ]),
    '',
    'Values are never stored; only the shape is committed.',
  ].join('\n');
  return doc('config', `Config ${action} — ${item.key}`, summary, content, ['config', item.env]);
}

export function createTestPipelineDoc(mode: TestRunMode, cases: TestCase[]): AppDoc {
  const summary = `Pipeline runs ${mode === 'deploy' ? 'on every deploy' : mode === 'both' ? 'on demand + every deploy' : 'on demand'}`;
  const content = [
    `## Cases (${cases.length})`,
    bullet(cases.map((entry) => `${entry.enabled ? '●' : '○'} ${entry.label} (${entry.kind} → ${entry.target})`)),
  ].join('\n');
  return doc('test', `Test pipeline — ${mode}`, summary, content, ['tests', mode]);
}

export function createTestCaseDoc(action: 'add' | 'update' | 'remove', test: TestCase): AppDoc {
  const summary = `${action} ${test.label} (${test.kind}, ${test.target === 'program' ? 'whole program' : test.target})`;
  const content = [
    `## Case`,
    bullet([
      `Expected: ${test.expectation || 'not specified'}`,
      `Status: ${test.enabled ? 'enabled' : 'disabled'}`,
    ]),
  ].join('\n');
  return doc('test', `Test ${action} — ${test.label}`, summary, content, ['tests', test.kind]);
}

export function createInterfaceDoc(target: 'ui' | 'api' | 'mcp', enabled: boolean, _appTitle: string): AppDoc {
  const label = target === 'ui' ? 'UI (human)' : target === 'api' ? 'REST API (program)' : 'MCP server (agent)';
  const summary = `${label} interface ${enabled ? 'on' : 'off'}`;
  const content = enabled
    ? `## Ships\n${target === 'ui' ? 'Inbound form (submit) and outbound result view' : target === 'api' ? 'Inbound requests + outbound responses on REST routes, auth, schema, OpenAPI docs' : 'Inbound tool calls + outbound results via MCP tools, resources, prompts, transport'}`
    : `## Removed\nInterface removed from the graph; the app no longer talks to this audience.`;
  return doc('decision', `Interface — ${label} ${enabled ? 'on' : 'off'}`, summary, content, ['interface', target]);
}

export function createBlockDoc(action: string, block: BlockDef): AppDoc {
  const summary = `${action} ${block.name} (${block.id})`;
  const content = [
    '## Block',
    bullet([
      `Id: ${block.id}`,
      `Kind: ${block.kind}`,
      `Function: ${block.role || '—'}`,
      `Placement: ${block.lane ?? 'auto'}`,
      `Ports: ${block.ports.length ? block.ports.map((port) => `${port.direction} ${port.name}: ${port.type}`).join(', ') : 'none'}`,
      `Custom: ${block.custom ? 'yes' : 'no'}`,
    ]),
  ].join('\n');
  return doc('decision', `Block ${action.toLowerCase()} — ${block.name}`, summary, content, ['block', block.id]);
}

export function createCoopDoc(command: string, summary: string): AppDoc {
  const clean = command.replace(/\s+/g, ' ').trim();
  const title = clean.length > 60 ? `${clean.slice(0, 57)}…` : clean || 'AI Co-op change';
  const content = ['## Request', clean, '', '## Result', summary || 'Updated the project contract via AI Co-op.'].join('\n');
  return doc('decision', `AI Co-op — ${title}`, summary || `AI Co-op: ${title}`, content, ['co-op', 'contract']);
}

export function createResetDoc(title: string): AppDoc {
  const summary = `Studio reset to starter program (${title})`;
  const content = '## Notes\nDocs from earlier sessions stay available through the snapshot history.';
  return doc('reset', `Reset — ${title}`, summary, content, ['reset']);
}

function summaryFromContent(content: string): string {
  const firstMeaningful = content
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('##'));
  if (!firstMeaningful) return '';
  return firstMeaningful.replace(/^- /, '').replace(/\*\*/g, '').slice(0, 140);
}

export function normalizeDocs(value: unknown): AppDoc[] {
  if (!Array.isArray(value)) return [];
  const kinds: AppDocKind[] = ['research', 'decision', 'strategy', 'design', 'config', 'test', 'reset'];
  return value
    .map((raw): AppDoc | null => {
      const entry = raw as Partial<AppDoc>;
      if (typeof entry.id !== 'string' || typeof entry.title !== 'string' || typeof entry.content !== 'string') return null;
      return {
        id: entry.id,
        kind: kinds.includes(entry.kind as AppDocKind) ? (entry.kind as AppDocKind) : 'research',
        title: entry.title.slice(0, 120),
        time: typeof entry.time === 'number' ? entry.time : Date.now(),
        summary: typeof entry.summary === 'string' ? entry.summary.slice(0, 160) : summaryFromContent(entry.content),
        content: entry.content.slice(0, 8000),
        tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 8) : [],
      };
    })
    .filter((entry): entry is AppDoc => entry !== null)
    .slice(-MAX_DOCS);
}

export function withDoc(docs: AppDoc[], entry: AppDoc): AppDoc[] {
  return [entry, ...docs].slice(0, MAX_DOCS);
}
