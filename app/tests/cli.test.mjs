// CLI tests (cli block).
// Covers contract case t-cli-workspace: `taraskit new` creates a portable workspace folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { appRoot, startOrchestrator, waitFor } from './orchestrator-harness.mjs';

let orch;

before(async () => {
  orch = await startOrchestrator();
});

after(async () => {
  if (orch) await orch.stop();
});

function runCli(args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(appRoot, 'scripts', 'taraskit.mjs'), ...args], {
      cwd,
      env: { ...process.env, TARASKIT_ORCHESTRATOR_URL: orch.base },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('t-cli-workspace: CLI creates a portable workspace folder', async () => {
  // `taraskit new "Reading List"` creates ./reading-list in the current directory.
  const created = await runCli(['new', 'Reading List'], orch.root);
  assert.equal(created.code, 0, created.stderr || created.stdout);
  assert.match(created.stdout, /Created project/);

  const dir = join(orch.root, 'reading-list');
  const contractFile = join(dir, '.taraskit', 'project.json');
  assert.ok(existsSync(contractFile), 'workspace .taraskit/project.json exists');
  const contract = JSON.parse(readFileSync(contractFile, 'utf8'));
  assert.equal(contract.brief.name, 'Reading List');
  assert.ok(existsSync(join(dir, 'opencode.jsonc')), 'opencode.jsonc written');
  assert.ok(existsSync(join(dir, '.mcp.json')), '.mcp.json written');
  assert.ok(existsSync(join(dir, 'AGENTS.md')), 'AGENTS.md written');
  assert.ok(existsSync(join(dir, 'app')) && statSync(join(dir, 'app')).isDirectory(), 'app/ folder created');
  assert.match(readFileSync(join(dir, 'opencode.jsonc'), 'utf8'), /TARASKIT_PROJECT_FILE/);

  // `taraskit list` shows the new workspace project.
  const listed = await runCli(['list'], orch.root);
  assert.equal(listed.code, 0, listed.stderr);
  assert.match(listed.stdout, /Reading List/);

  // `taraskit code <id>` triggers codegen through the orchestrator.
  const projects = await orch.api('/api/projects');
  const projectId = projects.data.projects.find((entry) => entry.workspaceDir === dir)?.projectId;
  assert.ok(projectId, 'project registered with the orchestrator');
  const coded = await runCli(['code', projectId, '--no-wait'], orch.root);
  assert.equal(coded.code, 0, coded.stderr || coded.stdout);
  assert.ok(coded.stdout.includes(`Scaffolding app code for ${projectId}`));
  await waitFor(
    async () => {
      const state = await orch.api(`/api/projects/${projectId}/code`);
      if (state.data?.manifest?.status === 'error') throw new Error(state.data.manifest.message ?? 'codegen failed');
      return state.data?.manifest?.status === 'ready' && state.data.manifest.files.length > 0;
    },
    { timeout: 30000, interval: 250, label: 'CLI-triggered codegen' },
  );
});
