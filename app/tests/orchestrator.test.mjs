// Orchestrator workspace sync tests (orchestrator block).
// Covers contract case t-workspace-sync against the real local orchestrator.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startOrchestrator, sampleSystemContract, waitFor } from './orchestrator-harness.mjs';

let orch;

before(async () => {
  orch = await startOrchestrator();
});

after(async () => {
  if (orch) await orch.stop();
});

async function subscribeEvents(projectId) {
  const controller = new AbortController();
  const response = await fetch(`${orch.base}/api/projects/${projectId}/events`, { signal: controller.signal });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const events = [];
  const pump = (async () => {
    try {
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
  return {
    events,
    close: () => {
      controller.abort();
      void pump;
    },
  };
}

test('t-workspace-sync: Workspace folder is the shared source of truth', async () => {
  const workspaceDir = join(orch.root, 'sync-workspace');
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Shared Sync', dir: workspaceDir }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;
  assert.ok(projectId);
  assert.equal(created.data.workspaceDir, workspaceDir);

  // Workspace scaffold: .taraskit/project.json, opencode.jsonc, AGENTS.md.
  const contractFile = join(workspaceDir, '.taraskit', 'project.json');
  assert.ok(existsSync(contractFile), 'workspace contract written');
  assert.ok(existsSync(join(workspaceDir, 'opencode.jsonc')), 'opencode config written');
  assert.ok(existsSync(join(workspaceDir, 'AGENTS.md')), 'workspace AGENTS.md written');

  // PUT contract writes the workspace file; GET reads it back.
  const contract = sampleSystemContract('Shared Sync');
  const put = await orch.api(`/api/projects/${projectId}/contract`, {
    method: 'PUT',
    body: JSON.stringify({ contract }),
  });
  assert.equal(put.status, 200);
  const onDisk = JSON.parse(readFileSync(contractFile, 'utf8'));
  assert.equal(onDisk.app.title, 'Shared Sync');
  assert.equal(onDisk.blocks.model.entities[0].id, 'task');
  const get = await orch.api(`/api/projects/${projectId}/contract`);
  assert.equal(get.status, 200);
  assert.equal(get.data.app.title, 'Shared Sync');

  // Shared history + test results persist in the workspace.
  const commit = {
    id: 'commit-sync-1',
    message: 'Initial commit',
    time: Date.now(),
    author: 'Tester',
    branch: 'main',
    parent: null,
    title: 'Shared Sync',
    changes: ['initial'],
    contract,
  };
  const historyPost = await orch.api(`/api/projects/${projectId}/history`, {
    method: 'POST',
    body: JSON.stringify({ entry: commit }),
  });
  assert.equal(historyPost.status, 200);
  const historyGet = await orch.api(`/api/projects/${projectId}/history`);
  assert.ok(historyGet.data.entries.some((entry) => entry.id === 'commit-sync-1'));
  assert.ok(existsSync(join(workspaceDir, '.taraskit', 'history.jsonl')));

  const testsPost = await orch.api(`/api/projects/${projectId}/tests`, {
    method: 'POST',
    body: JSON.stringify({ ranAt: Date.now(), passed: 2, failed: 0, results: [{ id: 'a', label: 'ok', status: 'pass' }] }),
  });
  assert.equal(testsPost.status, 200);
  const testsGet = await orch.api(`/api/projects/${projectId}/tests`);
  assert.equal(testsGet.data.tests.passed, 2);

  // Workspace registry: project is listed and can be re-registered by folder path.
  const list = await orch.api('/api/projects');
  assert.ok(list.data.projects.some((entry) => entry.projectId === projectId));
  const register = await orch.api('/api/workspaces/register', {
    method: 'POST',
    body: JSON.stringify({ dir: workspaceDir }),
  });
  assert.equal(register.status, 200);
  assert.equal(register.data.projectId, projectId);

  // External edits to the contract sync through the watcher (SSE event).
  const subscription = await subscribeEvents(projectId);
  await waitFor(() => subscription.events.length > 0, { timeout: 5000, label: 'SSE connect event' });
  const edited = { ...contract, app: { ...contract.app, title: 'Shared Sync v2' } };
  writeFileSync(contractFile, `${JSON.stringify(edited, null, 2)}\n`);
  await waitFor(
    () => subscription.events.some((event) => event.kind === 'contract' && event.contract?.app?.title === 'Shared Sync v2'),
    { timeout: 8000, label: 'external contract event' },
  );
  const afterEdit = await orch.api(`/api/projects/${projectId}/contract`);
  assert.equal(afterEdit.data.app.title, 'Shared Sync v2');

  // External app/ edits settle into a manifest owned by external-agent.
  mkdirSync(join(workspaceDir, 'app'), { recursive: true });
  writeFileSync(join(workspaceDir, 'app', 'index.html'), '<!doctype html><title>External</title>\n');
  await waitFor(
    () => {
      const manifestPath = join(workspaceDir, '.taraskit', 'code.json');
      if (!existsSync(manifestPath)) return false;
      try {
        return JSON.parse(readFileSync(manifestPath, 'utf8')).agent === 'external-agent';
      } catch {
        return false;
      }
    },
    { timeout: 12000, interval: 250, label: 'external-agent manifest' },
  );
  const manifest = JSON.parse(readFileSync(join(workspaceDir, '.taraskit', 'code.json'), 'utf8'));
  assert.equal(manifest.status, 'ready');
  assert.ok(manifest.files.some((file) => file.path === 'index.html'));
  subscription.close();
});
