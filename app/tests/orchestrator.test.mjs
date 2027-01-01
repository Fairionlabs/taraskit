// Orchestrator workspace sync tests (orchestrator block).
// Covers contract case t-workspace-sync against the real local orchestrator.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appRoot, startOrchestrator, sampleSystemContract, waitFor } from './orchestrator-harness.mjs';
import { registerTsHooks } from './ts-hooks.mjs';

registerTsHooks();
const { hashSource } = await import(pathToFileURL(join(appRoot, 'src/lib/pseudocode.ts')).href);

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

test('t-pseudocode: Pseudocode is generated on request and cached per file', async () => {
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Pseudo Co-op' }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;
  const workspaceDir = created.data.workspaceDir;

  const empty = await orch.api(`/api/projects/${projectId}/pseudocode`);
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.files, {});

  const content = 'export function add(a, b) {\n  if (!a) return 0;\n  return a + b;\n}\n';
  const generated = await orch.api(`/api/projects/${projectId}/pseudocode`, {
    method: 'POST',
    body: JSON.stringify({ file: 'src/math.js', content }),
  });
  assert.equal(generated.status, 200);
  assert.equal(generated.data.ok, true);
  const entry = generated.data.entry;
  assert.equal(entry.engine, 'scripted');
  assert.match(entry.text, /add\(a, b\)/);
  assert.match(entry.text, /If not a/);
  assert.match(entry.text, /Return a \+ b/);
  assert.equal(entry.sourceHash, hashSource(content));

  // Persisted in workspace .taraskit/pseudocode.json and returned by GET.
  const stored = JSON.parse(readFileSync(join(workspaceDir, '.taraskit', 'pseudocode.json'), 'utf8'));
  assert.equal(stored.files['src/math.js'].text, entry.text);
  const fetched = await orch.api(`/api/projects/${projectId}/pseudocode`);
  assert.equal(fetched.data.files['src/math.js'].sourceHash, entry.sourceHash);

  // Changing code does not regenerate: the cached entry keeps its old hash until a POST is requested.
  const changed = 'export function add(a, b) {\n  return a + b;\n}\n';
  const before = await orch.api(`/api/projects/${projectId}/pseudocode`);
  assert.equal(before.data.files['src/math.js'].sourceHash, hashSource(content));
  assert.notEqual(hashSource(content), hashSource(changed));
  const regenerated = await orch.api(`/api/projects/${projectId}/pseudocode`, {
    method: 'POST',
    body: JSON.stringify({ file: 'src/math.js', content: changed }),
  });
  assert.equal(regenerated.data.entry.sourceHash, hashSource(changed));
  assert.doesNotMatch(regenerated.data.entry.text, /If not a/);

  // Unsafe paths are rejected.
  const bad = await orch.api(`/api/projects/${projectId}/pseudocode`, {
    method: 'POST',
    body: JSON.stringify({ file: '../escape.js', content }),
  });
  assert.equal(bad.status, 400);
});

test('orchestrator: workspace MCP config keeps relative paths and is never overwritten', async () => {
  // Portable workspace: carries app/taraskit-mcp/dist/server.js → relative config paths.
  const portableDir = join(orch.root, 'portable-workspace');
  mkdirSync(join(portableDir, '.taraskit'), { recursive: true });
  mkdirSync(join(portableDir, 'app', 'taraskit-mcp', 'dist'), { recursive: true });
  writeFileSync(join(portableDir, 'app', 'taraskit-mcp', 'dist', 'server.js'), '// stub\n');
  writeFileSync(
    join(portableDir, '.taraskit', 'project.json'),
    `${JSON.stringify(sampleSystemContract('Portable'), null, 2)}\n`,
  );
  const registered = await orch.api('/api/workspaces/register', {
    method: 'POST',
    body: JSON.stringify({ dir: portableDir }),
  });
  assert.equal(registered.status, 200);
  const projectId = registered.data.projectId;

  const mcp = JSON.parse(readFileSync(join(portableDir, '.mcp.json'), 'utf8'));
  assert.deepEqual(mcp.mcpServers.taraskit.args, ['app/taraskit-mcp/dist/server.js']);
  assert.equal(mcp.mcpServers.taraskit.env.TARASKIT_PROJECT_FILE, '.taraskit/project.json');
  const opencode = JSON.parse(readFileSync(join(portableDir, 'opencode.jsonc'), 'utf8'));
  assert.deepEqual(opencode.mcp.servers.taraskit.command, ['node', 'app/taraskit-mcp/dist/server.js']);
  assert.equal(opencode.mcp.servers.taraskit.environment.TARASKIT_PROJECT_FILE, '.taraskit/project.json');

  // Developer-owned config: existing .mcp.json and committed opencode.jsonc are left untouched.
  const customMcp = `${JSON.stringify(
    { mcpServers: { taraskit: { command: 'node', args: ['custom.js'] }, other: { command: 'x' } } },
    null,
    2,
  )}\n`;
  writeFileSync(join(portableDir, '.mcp.json'), customMcp);
  writeFileSync(join(portableDir, 'opencode.jsonc'), '{ "custom": true }\n');
  const info = await orch.api(`/api/projects/${projectId}/mcp`);
  assert.equal(info.status, 200);
  assert.equal(readFileSync(join(portableDir, '.mcp.json'), 'utf8'), customMcp);
  assert.equal(readFileSync(join(portableDir, 'opencode.jsonc'), 'utf8'), '{ "custom": true }\n');

  // Generated per-project workspaces (no server inside) keep absolute paths.
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Generated WS' }),
  });
  assert.equal(created.status, 200);
  const generatedMcp = JSON.parse(readFileSync(join(created.data.workspaceDir, '.mcp.json'), 'utf8'));
  assert.ok(generatedMcp.mcpServers.taraskit.args[0].startsWith('/'));
  assert.ok(generatedMcp.mcpServers.taraskit.env.TARASKIT_PROJECT_FILE.endsWith('.taraskit/project.json'));
});

test('orchestrator: local Studio dev ports are allowed via CORS', async () => {
  const local = await fetch(`${orch.base}/health`, { headers: { Origin: 'http://localhost:46417' } });
  assert.equal(local.status, 200);
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:46417');

  const loopback = await fetch(`${orch.base}/api/projects/my-app/pseudocode`, {
    headers: { Origin: 'http://127.0.0.1:5174' },
  });
  assert.equal(loopback.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5174');

  const foreign = await fetch(`${orch.base}/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(foreign.headers.get('access-control-allow-origin'), 'http://localhost:5173');
});

test('t-coop-mode: Co-op switches between build and plan mode (read-only)', async () => {
  const created = await orch.api('/api/projects', {
    method: 'POST',
    body: JSON.stringify({ name: 'Mode Co-op' }),
  });
  assert.equal(created.status, 200);
  const projectId = created.data.projectId;
  const workspaceDir = created.data.workspaceDir;

  // Default session mode is build.
  const initial = await orch.api(`/api/projects/${projectId}/session`);
  assert.equal(initial.status, 200);
  assert.equal(initial.data.mode, 'build');

  // `/plan` switches the session to read-only plan mode and persists it.
  const plan = await orch.api(`/api/projects/${projectId}/coop`, {
    method: 'POST',
    body: JSON.stringify({ command: '/plan' }),
  });
  assert.equal(plan.status, 202);
  await waitFor(
    async () => {
      const session = await orch.api(`/api/projects/${projectId}/session`);
      return session.data.mode === 'plan' && !session.data.busy;
    },
    { label: 'plan mode' },
  );
  const stored = JSON.parse(readFileSync(join(workspaceDir, '.taraskit', 'coop-session.json'), 'utf8'));
  assert.equal(stored.mode, 'plan');

  // Plan mode blocks codegen.
  const codegen = await orch.api(`/api/projects/${projectId}/code`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(codegen.status, 409);
  assert.match(codegen.data.error, /Plan mode is read-only/);

  // Plan mode blocks mutating slash commands.
  await orch.api(`/api/projects/${projectId}/coop`, {
    method: 'POST',
    body: JSON.stringify({ command: '/code' }),
  });
  await waitFor(
    async () => {
      const session = await orch.api(`/api/projects/${projectId}/session`);
      return (
        !session.data.busy &&
        session.data.events.some((event) => event.kind === 'error' && /Plan mode is read-only/.test(event.text))
      );
    },
    { label: 'blocked /code' },
  );

  // A natural-language command in plan mode returns a read-only proposal, never "Applied".
  await orch.api(`/api/projects/${projectId}/coop`, {
    method: 'POST',
    body: JSON.stringify({ command: 'add a cache block' }),
  });
  await waitFor(
    async () => {
      const session = await orch.api(`/api/projects/${projectId}/session`);
      return (
        !session.data.busy &&
        session.data.events.some((event) => event.kind === 'success' && /Plan ready/.test(event.text))
      );
    },
    { label: 'plan proposal' },
  );
  const planSession = await orch.api(`/api/projects/${projectId}/session`);
  assert.ok(planSession.data.events.some((event) => event.kind === 'output' && /read-only proposal/.test(event.text)));
  assert.ok(!planSession.data.events.some((event) => event.kind === 'success' && /Applied to the project/.test(event.text)));

  // `POST /mode` (and `/build`) switches back to build; mutations are allowed again.
  const build = await orch.api(`/api/projects/${projectId}/mode`, {
    method: 'POST',
    body: JSON.stringify({ mode: 'build' }),
  });
  assert.equal(build.status, 200);
  assert.equal(build.data.mode, 'build');
  const buildSession = await orch.api(`/api/projects/${projectId}/session`);
  assert.equal(buildSession.data.mode, 'build');

  // A coop command can carry its mode too: mode "plan" switches the session before running.
  await orch.api(`/api/projects/${projectId}/coop`, {
    method: 'POST',
    body: JSON.stringify({ command: '/status', mode: 'plan' }),
  });
  await waitFor(
    async () => {
      const session = await orch.api(`/api/projects/${projectId}/session`);
      return session.data.mode === 'plan' && !session.data.busy;
    },
    { label: 'mode via coop payload' },
  );
  const badMode = await orch.api(`/api/projects/${projectId}/mode`, {
    method: 'POST',
    body: JSON.stringify({ mode: 'turbo' }),
  });
  assert.equal(badMode.status, 400);
});
