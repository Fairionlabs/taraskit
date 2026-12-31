// Code-drift detection tests (orchestrator + health + accept baseline).
// Covers contract case t-code-drift against the real local orchestrator.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startOrchestrator, sampleSystemContract, waitFor } from './orchestrator-harness.mjs';

let orch;

before(async () => {
  orch = await startOrchestrator();
});

after(async () => {
  if (orch) await orch.stop();
});

function subscribeEvents(projectId) {
  const controller = new AbortController();
  const events = [];
  const pump = (async () => {
    try {
      const response = await fetch(`${orch.base}/api/projects/${projectId}/events`, { signal: controller.signal });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) continue;
            try {
              events.push(JSON.parse(line.slice(5).trim()));
            } catch {
              // ignore malformed event
            }
          }
        }
      }
    } catch {
      // aborted on close
    }
  })();
  return { events, close: () => controller.abort(), pump };
}

test('t-code-drift: Code-only edits are detected without marking the blueprint misaligned', async () => {
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Drift Check' }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;
  const workspaceDir = created.data.workspaceDir;
  const contract = sampleSystemContract('Drift Check');
  const put = await orch.api(`/api/projects/${projectId}/contract`, {
    method: 'PUT',
    body: JSON.stringify({ contract }),
  });
  assert.equal(put.status, 200);

  // Scripted codegen writes app/ + manifest with the aligned baseline (appHash/baselineFiles).
  const code = await orch.api(`/api/projects/${projectId}/code`, {
    method: 'POST',
    body: JSON.stringify({ contract }),
  });
  assert.equal(code.status, 202);
  const manifestPath = join(workspaceDir, '.taraskit', 'code.json');
  await waitFor(
    () => {
      if (!existsSync(manifestPath)) return false;
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        return (
          manifest.status === 'ready' &&
          Boolean(manifest.appHash) &&
          Object.keys(manifest.baselineFiles ?? {}).length > 0
        );
      } catch {
        return false;
      }
    },
    { timeout: 15000, interval: 200, label: 'codegen manifest baseline' },
  );

  let health = await orch.api(`/api/projects/${projectId}/health`);
  assert.equal(health.data.health.aligned, 'aligned');
  assert.deepEqual(health.data.health.drift.files, []);

  const subscription = subscribeEvents(projectId);
  await waitFor(() => subscription.events.length > 0, { timeout: 5000, label: 'SSE connect event' });
  const firstFile = JSON.parse(readFileSync(manifestPath, 'utf8')).files[0].path;
  const appFile = join(workspaceDir, 'app', firstFile);
  const original = readFileSync(appFile, 'utf8');

  // 1. Edit a code file without touching the blueprint → drift appears, alignment stays aligned.
  writeFileSync(appFile, `${original}\n<!-- drift probe -->\n`);
  await waitFor(
    () => {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        return Array.isArray(manifest.codeOnlyEdits) && manifest.codeOnlyEdits.includes(firstFile);
      } catch {
        return false;
      }
    },
    { timeout: 12000, interval: 200, label: 'watcher drift manifest' },
  );
  const drifted = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.ok(drifted.appHash, 'baseline appHash kept');
  assert.ok(drifted.baselineFiles, 'baselineFiles kept');
  health = await orch.api(`/api/projects/${projectId}/health`);
  assert.equal(health.data.health.aligned, 'aligned');
  assert.ok(health.data.health.drift.files.includes(firstFile));

  // 2. Revert the edit → drift clears on its own.
  writeFileSync(appFile, original);
  await waitFor(
    () => {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        return !manifest.codeOnlyEdits || !manifest.codeOnlyEdits.includes(firstFile);
      } catch {
        return false;
      }
    },
    { timeout: 12000, interval: 200, label: 'watcher revert clears drift' },
  );
  health = await orch.api(`/api/projects/${projectId}/health`);
  assert.deepEqual(health.data.health.drift.files, []);

  // 3. Edit again and accept the current code as the new aligned baseline.
  writeFileSync(appFile, `${original}\n<!-- accepted drift -->\n`);
  await waitFor(
    () => {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        return Array.isArray(manifest.codeOnlyEdits) && manifest.codeOnlyEdits.includes(firstFile);
      } catch {
        return false;
      }
    },
    { timeout: 12000, interval: 200, label: 'second drift manifest' },
  );
  const accepted = await orch.api(`/api/projects/${projectId}/drift`, { method: 'POST' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.ok, true);
  assert.equal(accepted.data.manifest.codeOnlyEdits, undefined);
  health = await orch.api(`/api/projects/${projectId}/health`);
  assert.deepEqual(health.data.health.drift.files, []);

  subscription.close();
  await subscription.pump;
});
