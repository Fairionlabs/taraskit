#!/usr/bin/env node
/**
 * Tessera CLI — start projects from a terminal and trigger whole-project scaffolding.
 *
 * Talks to the local orchestrator (http://127.0.0.1:4317):
 *   node scripts/tessera.mjs new "Monthly budget app"
 *   node scripts/tessera.mjs list
 *   node scripts/tessera.mjs code [projectId] [--no-wait]
 *
 * Run inside a project workspace to omit projectId for `code`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const BASE = process.env.TESSERA_ORCHESTRATOR_URL ?? 'http://127.0.0.1:4317';

function usage() {
  console.log(`Tessera CLI

  tessera new [name] [--name "App name"] [--idea "..."] [--problem "..."] [--audience "..."] [--brief path]   create a workspace project (name optional; defaults to project id)
  tessera list                                                              list workspace projects
  tessera code [projectId] [--no-wait]                                      scaffold the whole app (builder agent)

Env: TESSERA_ORCHESTRATOR_URL (default ${BASE})`);
}

async function jsonFetch(path, options) {
  const response = await fetch(`${BASE}${path}`, options);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new Error(data?.error || `HTTP ${response.status} from ${BASE}${path}`);
  }
  return data;
}

function projectIdFromCwd() {
  let dir = process.cwd();
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(dir, '.tessera', 'project.json'))) return basename(dir);
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

async function requireOrchestrator() {
  try {
    const health = await jsonFetch('/health');
    if (!health?.ok) throw new Error('not ok');
  } catch {
    console.error(`Tessera orchestrator is not reachable at ${BASE}.`);
    console.error('Start it in another terminal:  cd /home/rasha/tessera/orchestrator && npm run dev');
    process.exit(1);
  }
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  if (index < 0) return undefined;
  return args[index + 1];
}

async function cmdNew(args) {
  const positional = args.filter((arg, index) => !arg.startsWith('--') && !(index > 0 && args[index - 1]?.startsWith('--')));
  const briefPath = argValue(args, '--brief');
  let brief = {};
  if (briefPath) {
    const resolved = resolve(process.cwd(), briefPath);
    try {
      brief = JSON.parse(readFileSync(resolved, 'utf8'));
    } catch (error) {
      console.error(`Could not read brief file ${resolved}: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  }
  const name =
    argValue(args, '--name')?.trim() || positional.join(' ').trim() || String(brief.name ?? brief.title ?? '').trim();
  const idea = argValue(args, '--idea') ?? brief.idea;
  const problem = argValue(args, '--problem') ?? brief.problem;
  const audience = argValue(args, '--audience') ?? brief.audience;
  const result = await jsonFetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, idea, problem, audience }),
  });
  console.log(`Created project ${result.projectId} — ${result.title || name || result.projectId}`);
  console.log(`Workspace: ${result.workspaceDir}`);
  console.log('');
  console.log('Next:');
  console.log(`  cd ${result.workspaceDir}`);
  console.log('  opencode run --agent tessera-coop --auto "The brief is confirmed. Set up this project from scratch from the brief using the tessera MCP tools: replace the draft app, build blocks/model, design directions and project-specific tests, then validate + compile."');
  console.log(`  node /home/rasha/tessera/scripts/tessera.mjs code   # scaffold the whole app from the blueprint`);
  console.log('');
  console.log('Open Tessera Studio to see the project — it appears in the Project menu automatically.');
}

async function cmdList() {
  const result = await jsonFetch('/api/projects');
  const projects = result?.projects ?? [];
  if (!projects.length) {
    console.log('No workspace projects yet. Create one:  tessera new "My app"');
    return;
  }
  for (const project of projects) {
    const when = new Date(project.updatedAt || Date.now()).toLocaleString();
    console.log(`${project.projectId}  ${project.title}  ·  updated ${when}`);
  }
}

async function cmdCode(args) {
  const noWait = args.includes('--no-wait');
  const positional = args.filter((arg) => !arg.startsWith('--'));
  const projectId = positional[0] || projectIdFromCwd();
  if (!projectId) {
    console.error('No projectId given and no .tessera/project.json found in this folder.');
    console.error('Run inside a Tessera workspace or pass:  tessera code <projectId>');
    process.exit(1);
  }
  await jsonFetch(`/api/projects/${encodeURIComponent(projectId)}/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  console.log(`Scaffolding app code for ${projectId}…`);
  if (noWait) return;
  const started = Date.now();
  for (;;) {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 2000));
    const state = await jsonFetch(`/api/projects/${encodeURIComponent(projectId)}/code`);
    const manifest = state?.manifest;
    if (manifest?.status === 'ready') {
      const files = (manifest.files ?? []).map((file) => file.path).join(', ');
      console.log(`App code ready (${manifest.agent ?? 'builder'}): ${files}`);
      return;
    }
    if (manifest?.status === 'error') {
      console.error(`Code generation failed: ${manifest.message ?? 'unknown error'}`);
      process.exit(1);
    }
    if (Date.now() - started > 15 * 60 * 1000) {
      console.error('Timed out waiting for code generation (still running in orchestrator).');
      process.exit(1);
    }
    if (process.stdout.isTTY) process.stdout.write('.');
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    usage();
    return;
  }
  await requireOrchestrator();
  switch (command) {
    case 'new':
      await cmdNew(args);
      break;
    case 'list':
    case 'ls':
      await cmdList();
      break;
    case 'code':
    case 'scaffold':
      await cmdCode(args);
      break;
    default:
      console.error(`Unknown command: ${command}`);
      usage();
      process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
