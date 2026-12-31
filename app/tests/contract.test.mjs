// Contract invariants for the TarasKit Studio project blueprint + its code map.
// Runs with `node --test tests/contract.test.mjs` (no dependencies).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerTsHooks } from './ts-hooks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
registerTsHooks();

const contractPath = process.env.TARASKIT_PROJECT_FILE
  ? process.env.TARASKIT_PROJECT_FILE
  : join(appRoot, '..', '.taraskit', 'project.json');
const contract = JSON.parse(readFileSync(contractPath, 'utf8'));
const ts = (rel) => pathToFileURL(join(appRoot, rel)).href;

const { compileProgram } = await import(ts('src/lib/compile.ts'));
const { buildGeneratedConfig } = await import(ts('src/lib/config.ts'));

function compileContract() {
  const optional = {};
  for (const [key, value] of Object.entries(contract.blocks.enabled ?? {})) {
    if (value) optional[key] = { source: value.source === 'auto' ? 'auto' : 'manual' };
  }
  return compileProgram(
    contract.app,
    contract.brief.idea,
    contract.tuning,
    optional,
    contract.blocks.removed ?? [],
    1,
    Date.UTC(2026, 0, 1),
    contract.blocks.custom ?? [],
    contract.blocks.overrides ?? {},
    contract.blocks.connections ?? [],
    contract.blocks.constraints ?? [],
    contract.blocks.model,
  );
}

const EXPECTED_BLOCKS = [
  'queue',
  'studio-ui',
  'cli',
  'taraskit-mcp',
  'orchestrator',
  'session-manager',
  'codegen-job',
  'app-runner',
  'compiler',
  'schema-package',
  'browser-storage',
  'workspace-store',
  'agent-pack',
  'e2e-suite',
];

test('contract: AppSpec carries the Studio 3001 ink/grid shell copy', () => {
  assert.equal(contract.schemaVersion, '0.2.0');
  assert.equal(contract.app.title, 'TarasKit');
  assert.equal(contract.app.kicker, 'Studio');
  assert.equal(contract.app.headline, 'Own the blueprint. Let AI move fast inside it.');
  assert.equal(contract.app.ctaLabel, 'Open Studio');
  assert.equal(contract.app.formTitle, 'Project Brief');
  assert.equal(contract.app.submitLabel, 'Commit brief');
  assert.equal(contract.app.successTitle, 'Blueprint committed');
  assert.equal(contract.app.theme, 'ink');
  assert.equal(contract.app.motif, 'grid');
  assert.equal(contract.app.itemsLabel, 'Studio areas');
  assert.deepEqual(
    contract.app.items.map((item) => item.id),
    ['program-graph', 'preview', 'designs', 'tests', 'code', 'coop', 'brief', 'config', 'docs-history', 'plan'],
  );
  assert.deepEqual(
    contract.app.fields.map((field) => field.id),
    ['name', 'idea', 'problem', 'audience', 'direction_count'],
  );
  assert.equal(contract.app.storage.collection, 'projects');
  assert.equal(contract.app.processing.referencePrefix, 'TK');
  assert.equal(contract.app.output.label, 'Compiled blueprint');
  assert.deepEqual(contract.app.tags, ['studio', 'open-source']);
});

test('contract: 13 system blocks + write queue, 16 connections, 7 constraints and the App Model', () => {
  assert.deepEqual(
    contract.blocks.custom.map((block) => block.id).sort(),
    [...EXPECTED_BLOCKS].filter((id) => id !== 'queue').sort(),
  );
  assert.equal(contract.blocks.enabled.queue.source, 'manual');
  assert.equal(contract.blocks.connections.length, 16);
  assert.equal(contract.blocks.constraints.length, 7);
  assert.deepEqual(contract.blocks.removed, ['ui', 'io', 'processing', 'storage']);
  const model = contract.blocks.model;
  assert.deepEqual(
    model.entities.map((entity) => entity.id),
    ['project', 'commit', 'test_case', 'test_result', 'config_item', 'design_direction', 'coop_session'],
  );
  assert.equal(model.flows.length, 12);
  assert.equal(model.views.length, 14);
  assert.deepEqual(
    model.jobs.map((job) => job.id),
    ['codegen_job', 'workspace_watch', 'app_tests_job'],
  );
  assert.equal(model.integrations.length, 6);
  assert.equal(contract.design.designId, 'studio-3001');
  assert.deepEqual(
    contract.config.map((entry) => entry.key).sort(),
    ['DATABASE_URL', 'PUBLIC_API_URL', 'QUEUE_ID', 'SERVICE_TOKEN'],
  );
  assert.equal(contract.tests.cases.length, 14);
  assert.ok(contract.tests.cases.some((entry) => entry.id === 't-coop-mode'));
  assert.ok(contract.tests.cases.some((entry) => entry.id === 't-code-drift'));
  assert.ok(contract.tests.cases.some((entry) => entry.id === 't-coop-config-tune'));
  assert.ok(contract.tests.cases.some((entry) => entry.id === 't-pseudocode'));
  assert.ok(contract.tests.cases.every((entry) => entry.enabled && entry.expectation.trim().length > 0));
});

test('contract: deterministic compiler emits all 14 blocks, connections, constraints and model', () => {
  const program = compileContract();
  assert.equal(program.blocks.length, EXPECTED_BLOCKS.length);
  assert.deepEqual(program.blocks.map((block) => block.id).sort(), [...EXPECTED_BLOCKS].sort());
  assert.match(program.target, /workers/);
  assert.equal(program.connections.length, 16);
  assert.equal(program.constraints.length, 7);
  assert.equal(program.model.entities.length, 7);
  assert.equal(program.model.flows.length, 12);
  assert.match(program.code, /block if\.studioUi @interface\(human\)/);
  assert.match(program.code, /studio-ui\.orchestrator -> orchestrator\.api\s+\/\/ REST\/SSE/);
  assert.match(program.code, /constraints \{/);
  // Same inputs compile to the same output (deterministic, no network/model).
  const again = compileContract();
  assert.equal(again.code, program.code);
  assert.equal(again.target, program.target);
});

test('contract: config keys follow resolved system block runtimes', () => {
  const program = compileContract();
  const config = buildGeneratedConfig({ spec: contract.app, program, sliders: contract.tuning });
  const keys = new Set(config.map((entry) => entry.key));
  assert.ok(keys.has('PUBLIC_API_URL'), 'studio-ui interface proposes PUBLIC_API_URL');
  assert.ok(keys.has('SERVICE_TOKEN'), 'orchestrator processor proposes SERVICE_TOKEN');
  assert.ok(keys.has('DATABASE_URL'), 'browser-storage store proposes DATABASE_URL');
  assert.ok(keys.has('QUEUE_ID'), 'enabled queue modifier proposes QUEUE_ID');
});

test('contract: design direction studio-3001 tokens match src/styles.css', () => {
  const css = readFileSync(join(appRoot, 'src', 'styles.css'), 'utf8');
  const direction = contract.design.directions.find((entry) => entry.id === 'studio-3001');
  assert.ok(direction, 'studio-3001 direction exists');
  assert.equal(direction.layout, 'split');
  assert.equal(direction.radius, 'soft');
  assert.equal(direction.display, 'sans');
  assert.equal(direction.density, 'compact');
  for (const hex of [direction.bg, direction.card, direction.ink, direction.accent, direction.soft, direction.muted, direction.danger]) {
    assert.ok(css.toLowerCase().includes(hex.toLowerCase()), `src/styles.css defines ${hex}`);
  }
  assert.ok(css.includes('--stage:'), 'sage stage token exists');
  const prototype = readFileSync(join(appRoot, 'designs', 'studio-3001', 'index.html'), 'utf8');
  assert.match(prototype, /css\/tokens\.css/);
  assert.match(prototype, /js\/app\.js/);
});

test('contract: code-map owns every compiled block and every referenced file range', () => {
  const codeMap = JSON.parse(readFileSync(join(appRoot, 'code-map.json'), 'utf8'));
  const program = compileContract();
  const blockIds = program.blocks.map((block) => block.id);
  for (const id of blockIds) {
    assert.ok(Array.isArray(codeMap.blocks[id]) && codeMap.blocks[id].length > 0, `code-map has entries for ${id}`);
  }
  const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|json|jsonc|css|html|md|sql|txt|jsonl)$/i;
  const lineCounts = new Map();
  for (const [id, locations] of Object.entries(codeMap.blocks)) {
    assert.ok(Array.isArray(locations), `code-map.blocks.${id} is an array`);
    for (const location of locations) {
      assert.ok(typeof location.file === 'string' && location.file.length > 0, `${id}: file path`);
      const full = join(appRoot, location.file);
      assert.ok(existsSync(full), `${id}: ${location.file} exists`);
      assert.ok(Number.isInteger(location.start) && location.start >= 1, `${id}: ${location.file} start >= 1`);
      assert.ok(Number.isInteger(location.end) && location.end >= location.start, `${id}: ${location.file} end >= start`);
      const checked = location.file.startsWith('tests/') || location.file === 'scripts/taraskit.mjs';
      if (!TEXT_FILE.test(location.file) || !checked) continue;
      if (!lineCounts.has(location.file)) {
        const text = readFileSync(full, 'utf8');
        lineCounts.set(location.file, text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length);
      }
      const total = lineCounts.get(location.file);
      assert.ok(location.end <= total, `${id}: ${location.file} end ${location.end} <= ${total} lines`);
    }
  }
  const targets = new Set(contract.tests.cases.map((entry) => entry.target));
  for (const target of targets) {
    assert.ok(target === 'program' || blockIds.includes(target), `test target ${target} is a compiled block`);
    if (target !== 'program') assert.ok(codeMap.blocks[target]?.length > 0, `test target ${target} is mapped in code-map`);
  }
});
