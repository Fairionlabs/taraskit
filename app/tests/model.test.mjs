// App Model coverage for the Studio contract: one test per entity, flow, job and integration.
// Exercises the real in-browser model interpreter (src/lib/modelRuntime.ts) against blocks.model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerTsHooks } from './ts-hooks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
registerTsHooks();
const ts = (rel) => pathToFileURL(join(appRoot, rel)).href;

const { normalizeModel, validateModel } = await import(ts('src/lib/model.ts'));
const { createModelState, runFlow, runJob, sampleInputForFlow } = await import(ts('src/lib/modelRuntime.ts'));

const contractPath = process.env.TARASKIT_PROJECT_FILE
  ? process.env.TARASKIT_PROJECT_FILE
  : join(appRoot, '..', '.taraskit', 'project.json');
const contract = JSON.parse(readFileSync(contractPath, 'utf8'));
const model = normalizeModel(contract.blocks.model);
const FIELD_TYPES = new Set(['text', 'number', 'boolean', 'date', 'enum', 'relation', 'json', 'email', 'tel']);

test('model: contract App Model validates with no issues', () => {
  assert.deepEqual(validateModel(model), []);
});

for (const entity of model.entities) {
  test(`model entity ${entity.id}: ${entity.name} has valid typed fields`, () => {
    assert.ok(entity.id && entity.name);
    assert.ok(Array.isArray(entity.fields) && entity.fields.length > 0, `${entity.id} has fields`);
    for (const field of entity.fields) {
      assert.ok(field.id && field.label, `${entity.id}.${field.id} labelled`);
      assert.ok(FIELD_TYPES.has(field.type), `${entity.id}.${field.id} type ${field.type} is valid`);
      if (field.type === 'enum') assert.ok(Array.isArray(field.options) && field.options.length > 0);
    }
    if (entity.tenantScoped) assert.equal(entity.tenantScoped, true);
  });
}

for (const flow of model.flows) {
  test(`model flow ${flow.id}: ${flow.label} runs in order in the preview interpreter`, () => {
    const state = createModelState(model);
    const input = sampleInputForFlow(state, flow);
    const result = runFlow(state, flow.id, input);
    assert.equal(result.ok, true, result.message ?? `flow ${flow.id} failed`);
    assert.equal(result.events.length, flow.steps.length, `${flow.id} executed every step`);
    assert.deepEqual(
      result.events.map((event) => event.kind),
      flow.steps.map((step) => step.op),
    );
  });
}

for (const job of model.jobs) {
  test(`model job ${job.id}: ${job.label} triggers its flow`, () => {
    assert.ok(['schedule', 'event', 'webhook'].includes(job.trigger));
    const state = createModelState(model);
    const result = runJob(state, job.id);
    assert.equal(result.ok, true, result.message ?? `job ${job.id} failed`);
    assert.equal(result.flowId, job.flow);
  });
}

for (const integration of model.integrations) {
  test(`model integration ${integration.id}: ${integration.provider} is env-configured, never inline`, () => {
    assert.ok(integration.provider && integration.label);
    if (integration.flow) assert.ok(model.flows.some((flow) => flow.id === integration.flow));
    if (integration.envKey) {
      assert.match(integration.envKey, /^[A-Z][A-Z0-9_]+$/);
      const sources = [
        join(appRoot, 'orchestrator', 'src', 'index.ts'),
        join(appRoot, 'taraskit-mcp', 'src', 'server.ts'),
        join(appRoot, 'opencode.jsonc'),
      ];
      const found = sources.some((file) => existsSync(file) && readFileSync(file, 'utf8').includes(integration.envKey));
      assert.ok(found, `${integration.envKey} is read from the environment`);
    } else {
      const haystack = [
        readFileSync(join(appRoot, 'orchestrator', 'src', 'index.ts'), 'utf8'),
      ].join('\n');
      const marker = integration.id === 'design_reference' ? '/api/design/reference' : 'opencode.db';
      assert.ok(haystack.includes(marker), `${integration.id} is wired to ${marker}`);
    }
  });
}
