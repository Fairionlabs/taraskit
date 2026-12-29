#!/usr/bin/env node
/**
 * TarasKit CLI — start projects from a terminal and trigger whole-project scaffolding.
 *
 * Talks to the local orchestrator (http://127.0.0.1:4317):
 *   node scripts/taraskit.mjs new "Monthly budget app"
 *   node scripts/taraskit.mjs list
 *   node scripts/taraskit.mjs code [projectId] [--no-wait]
 *
 * Run inside a project workspace to omit projectId for `code`.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Back-compat: accept legacy TESSERA_* env names for one release.
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('TESSERA_') && value !== undefined) {
    const next = `TARASKIT_${key.slice('TESSERA_'.length)}`;
    if (process.env[next] === undefined) process.env[next] = value;
  }
}

const BASE = process.env.TARASKIT_ORCHESTRATOR_URL ?? 'http://127.0.0.1:4317';
const SELF = fileURLToPath(import.meta.url);

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'taraskit-app';
}

function usage() {
  console.log(`TarasKit CLI

  taraskit new [name] [--name "App name"] [--dir path] [--library] [--idea "..."] [--problem "..."] [--audience "..."] [--brief path]
                                                                            create a workspace project in ./<slug> (default) or --dir; --library uses ~/.taraskit/projects
  taraskit list                                                              list workspace projects
  taraskit code [projectId] [--no-wait]                                      scaffold the whole app (builder agent)

Env: TARASKIT_ORCHESTRATOR_URL (default ${BASE})`);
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

async function projectIdFromCwd() {
  let dir = process.cwd();
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(dir, '.taraskit', 'project.json')) || existsSync(join(dir, '.tessera', 'project.json'))) {
      try {
        const result = await jsonFetch('/api/projects');
        const match = (result?.projects ?? []).find(
          (entry) => entry.workspaceDir && resolve(entry.workspaceDir) === resolve(dir),
        );
        if (match?.projectId) return match.projectId;
      } catch {
        // fall back to folder name
      }
      return basename(dir);
    }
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
    console.error(`TarasKit orchestrator is not reachable at ${BASE}.`);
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
  const library = args.includes('--library') || args.includes('--global');
  const dirArg = argValue(args, '--dir');
  let targetDir = '';
  if (dirArg) {
    const expanded = dirArg.startsWith('~/') ? join(homedir(), dirArg.slice(2)) : dirArg;
    targetDir = resolve(process.cwd(), expanded);
  } else if (!library) {
    targetDir = resolve(process.cwd(), slugify(name || brief.name || brief.title || String(brief.idea ?? '').slice(0, 40)));
  }
  if (targetDir && existsSync(targetDir)) {
    try {
      if (readdirSync(targetDir).length > 0) {
        console.error(`Workspace folder already exists and is not empty: ${targetDir}`);
        console.error('Pick another name, use --dir <path>, or pass --library to create it under ~/.taraskit/projects.');
        process.exit(1);
      }
    } catch {
      console.error(`Cannot use workspace folder: ${targetDir}`);
      process.exit(1);
    }
  }
  const result = await jsonFetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, idea, problem, audience, ...(targetDir ? { dir: targetDir } : {}) }),
  });
  const rel = relative(process.cwd(), result.workspaceDir);
  const shown = rel && !rel.startsWith('..') ? rel : result.workspaceDir;
  console.log(`Created project ${result.projectId} — ${result.title || name || result.projectId}`);
  console.log(`Workspace: ${result.workspaceDir}`);
  console.log('');
  console.log('Next:');
  console.log(`  cd ${shown}`);
  console.log('  opencode run --agent taraskit-coop --auto "The brief is confirmed. Set up this project from scratch from the brief using the taraskit MCP tools: replace the draft app, build blocks/model, design directions and project-specific tests, then validate + compile."');
  console.log(`  node ${SELF} code   # scaffold the whole app from the blueprint`);
  console.log('');
  console.log('Open TarasKit Studio to see the project — it appears in the Project menu automatically.');
}

async function cmdList() {
  const result = await jsonFetch('/api/projects');
  const projects = result?.projects ?? [];
  if (!projects.length) {
    console.log('No workspace projects yet. Create one:  taraskit new "My app"');
    return;
  }
  for (const project of projects) {
    const when = new Date(project.updatedAt || Date.now()).toLocaleString();
    console.log(`${project.projectId}  ${project.title}  ·  updated ${when}${project.workspaceDir ? `  ·  ${project.workspaceDir}` : ''}`);
  }
}

async function cmdCode(args) {
  const noWait = args.includes('--no-wait');
  const positional = args.filter((arg) => !arg.startsWith('--'));
  const projectId = positional[0] || (await projectIdFromCwd());
  if (!projectId) {
    console.error('No projectId given and no .taraskit/project.json found in this folder.');
    console.error('Run inside a TarasKit workspace or pass:  taraskit code <projectId>');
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
