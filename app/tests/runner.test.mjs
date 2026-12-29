// App runner tests (app-runner block).
// Covers contract case t-runner-health: starts the generated app, health strip, app tests.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startOrchestrator, sampleSystemContract, waitFor } from './orchestrator-harness.mjs';

let orch;

before(async () => {
  orch = await startOrchestrator();
});

after(async () => {
  if (orch) await orch.stop();
});

test('t-runner-health: Runner starts generated app and health strip reports status', async () => {
  const workspaceDir = join(orch.root, 'runner-workspace');
  const contract = sampleSystemContract('Runner App');
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Runner App', dir: workspaceDir, contract }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;

  // Generate the scripted system app first.
  const trigger = await orch.api(`/api/projects/${projectId}/code`, { method: 'POST', body: '{}' });
  assert.equal(trigger.status, 202);
  await waitFor(
    async () => {
      const state = await orch.api(`/api/projects/${projectId}/code`);
      if (state.data?.manifest?.status === 'error') {
        throw new Error(`codegen failed: ${state.data.manifest.message ?? orch.logs()}`);
      }
      return state.data?.manifest?.status === 'ready';
    },
    { timeout: 30000, interval: 250, label: 'codegen ready' },
  );

  // Start the generated app on a free local port.
  const start = await orch.api(`/api/projects/${projectId}/run`, {
    method: 'POST',
    body: JSON.stringify({ action: 'start' }),
  });
  assert.equal(start.status, 200);
  assert.equal(start.data.run.status, 'running', start.data.run.error ?? 'runner running');
  assert.match(start.data.run.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

  // The real Worker + frontend respond through the runner.
  const healthResponse = await fetch(`${start.data.run.url}__taraskit/health`);
  assert.equal(healthResponse.status, 200);
  const runnerHealth = await healthResponse.json();
  assert.equal(runnerHealth.ok, true);
  assert.equal(runnerHealth.mode, 'node');
  assert.equal(runnerHealth.db, true);
  const home = await fetch(start.data.run.url);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<!doctype html>|<html/i);

  // Health strip: aligned, boot, schema, tests, orphans, git.
  const health = await orch.api(`/api/projects/${projectId}/health`);
  assert.equal(health.status, 200);
  const strip = health.data.health;
  assert.equal(strip.aligned, 'aligned');
  assert.equal(strip.boot, 'running');
  assert.equal(strip.schema, 'ready');
  assert.ok(strip.orphans && typeof strip.orphans.count === 'number');
  assert.ok(strip.git && typeof strip.git.state === 'string');
  assert.ok(strip.tests && typeof strip.tests.status === 'string');

  // Real app tests run with node --test and results parse.
  const runTests = await orch.api(`/api/projects/${projectId}/run/tests`, { method: 'POST', body: '{}' });
  assert.equal(runTests.status, 200);
  const testRun = runTests.data.run;
  assert.ok(Array.isArray(testRun.results) && testRun.results.length > 0, testRun.error ?? 'app tests ran');
  assert.equal(testRun.failed, 0, JSON.stringify(testRun.results.filter((entry) => entry.status === 'fail')));
  assert.ok(testRun.passed > 0);

  // Health strip reflects passing app tests.
  const healthAfter = await orch.api(`/api/projects/${projectId}/health`);
  assert.equal(healthAfter.data.health.tests.status, 'pass');

  // Stop the runner.
  const stop = await orch.api(`/api/projects/${projectId}/run`, {
    method: 'POST',
    body: JSON.stringify({ action: 'stop' }),
  });
  assert.equal(stop.status, 200);
  assert.equal(stop.data.run.status, 'stopped');
});
