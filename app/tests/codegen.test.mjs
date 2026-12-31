// Codegen job tests (codegen-job block).
// Covers contract case t-codegen-align: scripted fallback writes app/ in place with a manifest.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startOrchestrator, sampleSystemContract, waitFor } from './orchestrator-harness.mjs';

let orch;

before(async () => {
  orch = await startOrchestrator();
});

after(async () => {
  if (orch) await orch.stop();
});

test('t-codegen-align: Codegen job writes app/ in place with code-map manifest', async () => {
  const workspaceDir = join(orch.root, 'codegen-workspace');
  const contract = sampleSystemContract('Task Tracker');
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Task Tracker', dir: workspaceDir, contract }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;

  const trigger = await orch.api(`/api/projects/${projectId}/code`, { method: 'POST', body: '{}' });
  assert.equal(trigger.status, 202);

  const manifest = await waitFor(
    async () => {
      const state = await orch.api(`/api/projects/${projectId}/code`);
      const current = state.data?.manifest;
      if (!current) return false;
      if (current.status === 'error') throw new Error(`codegen failed: ${current.message ?? orch.logs()}`);
      return current.status === 'ready' ? current : false;
    },
    { timeout: 30000, interval: 250, label: 'codegen manifest ready' },
  );

  // One coherent app scaffolded per system block folder.
  const paths = manifest.files.map((file) => file.path);
  for (const expected of [
    'frontend/index.html',
    'backend/worker.js',
    'backend/db.js',
    'backend/local-d1.js',
    'backend/wrangler.jsonc',
    'database/schema.sql',
    'shared/index.js',
    'tests/model.test.mjs',
  ]) {
    assert.ok(paths.includes(expected), `generated ${expected}`);
    assert.ok(existsSync(join(workspaceDir, 'app', expected)), `on disk: ${expected}`);
  }
  // code-map.json is metadata (hidden from the app file list) but always written on disk.
  assert.ok(!paths.includes('code-map.json'), 'code-map.json is hidden from the manifest file list');
  assert.ok(existsSync(join(workspaceDir, 'app', 'code-map.json')), 'on disk: code-map.json');

  // Schema is D1/SQLite with tenant_id + index for the tenant-scoped entity.
  const schema = readFileSync(join(workspaceDir, 'app', 'database', 'schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS task/);
  assert.match(schema, /tenant_id TEXT NOT NULL/);
  assert.match(schema, /CREATE INDEX IF NOT EXISTS idx_task_tenant/);

  // Manifest + code-map carry the block map and the contract fingerprint.
  assert.equal(manifest.agent, 'scripted');
  assert.match(manifest.contractHash, /^[a-z0-9]+$/i);
  assert.ok(manifest.blockMap.backend.length > 0);
  assert.ok(manifest.blockMap.database.length > 0);
  const codeMap = JSON.parse(readFileSync(join(workspaceDir, 'app', 'code-map.json'), 'utf8'));
  for (const blockId of ['frontend', 'backend', 'database', 'shared']) {
    assert.ok(codeMap.blocks[blockId]?.length > 0, `code-map maps ${blockId}`);
  }

  // Aligned contract is stored next to the manifest.
  assert.ok(existsSync(join(workspaceDir, '.taraskit', 'code.json')));
  assert.ok(existsSync(join(workspaceDir, '.taraskit', 'aligned-contract.json')));

  // Changing the blueprint marks the app code stale (changed areas reported).
  const updated = { ...contract, app: { ...contract.app, title: 'Task Tracker v2' } };
  const put = await orch.api(`/api/projects/${projectId}/contract`, {
    method: 'PUT',
    body: JSON.stringify({ contract: updated }),
  });
  assert.equal(put.status, 200);
  const state = await orch.api(`/api/projects/${projectId}/code`);
  assert.equal(state.data.manifest.status, 'ready');
  assert.notEqual(state.data.manifest.contractHash, state.data.contractHash);
  assert.equal(state.data.changes.changed, true);
  assert.ok(state.data.changes.lines.some((line) => line.includes('app.title')));
});
