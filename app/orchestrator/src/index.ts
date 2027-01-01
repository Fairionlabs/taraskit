import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { contractFingerprint, summarizeContractChanges, type CodeBlockLocation, type CodeManifest } from '../../src/lib/code.ts';
import { hashSource, pseudocodeFromCode, type PseudocodeEntry, type PseudocodeMap } from '../../src/lib/pseudocode.ts';
import type { AppHealth, AppTestResult, AppTestRun, DeployState, RunnerLogLine, RunnerState } from '../../src/lib/runner.ts';

// Back-compat: accept legacy TESSERA_* env names for one release.
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('TESSERA_') && value !== undefined) {
    const next = `TARASKIT_${key.slice('TESSERA_'.length)}`;
    if (process.env[next] === undefined) process.env[next] = value;
  }
}

/**
 * TarasKit local orchestrator (Phase 1).
 *
 * - One session + workspace per project id (multi-project: switching never drops work).
 * - Runs the local `opencode run --agent taraskit-coop` per command in the project's
 *   workspace (contract file + opencode.jsonc + .opencode agents/skill).
 * - Handles OpenCode slash commands (/models, /agents, /status, /new, /btw, …) and
 *   streams Co-op events + metrics over SSE; returns the updated contract when changed.
 * - Co-op build/plan mode per session: /plan (or mode "plan") runs the read-only
 *   taraskit-coop-plan agent and blocks codegen/contract writes; /build applies changes.
 * - Falls back to a deterministic scripted mode when OpenCode is unavailable.
 */

const PORT = Number(process.env.TARASKIT_ORCHESTRATOR_PORT ?? 4317);
const HOST = process.env.TARASKIT_ORCHESTRATOR_HOST ?? '127.0.0.1';
const ALLOWED_ORIGIN = process.env.TARASKIT_STUDIO_ORIGIN ?? 'http://localhost:5173';
const COOP_AGENT = process.env.TARASKIT_AGENT ?? 'taraskit-coop';
const COOP_PLAN_AGENT = process.env.TARASKIT_PLAN_AGENT ?? 'taraskit-coop-plan';
const DEFAULT_MODEL = process.env.TARASKIT_MODEL ?? '';
const OPENCODE_BIN = process.env.OPENCODE_BIN ?? 'opencode';
const FORCE_SCRIPTED = process.env.TARASKIT_OPENCODE === 'off';
const RUN_TIMEOUT_MS = Number(process.env.TARASKIT_RUN_TIMEOUT_MS ?? 240000);

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKSPACE_ROOT = process.env.TARASKIT_WORKSPACE_ROOT ?? join(homedir(), '.taraskit', 'projects');
const USE_LEGACY_WORKSPACE_PATHS = !process.env.TARASKIT_WORKSPACE_ROOT;
const LEGACY_WORKSPACE_ROOT = USE_LEGACY_WORKSPACE_PATHS ? join(homedir(), '.tessera', 'projects') : '';
const LEGACY_WORKSPACE_REGISTRY = USE_LEGACY_WORKSPACE_PATHS ? join(homedir(), '.tessera', 'workspaces.json') : '';
const MCP_SERVER = join(REPO_ROOT, 'taraskit-mcp', 'dist', 'server.js');
const OPENCODE_DB = join(homedir(), '.local', 'share', 'opencode', 'opencode.db');
const MODELS_CACHE = join(homedir(), '.cache', 'opencode', 'models.json');

const opencodeAvailable = (() => {
  if (FORCE_SCRIPTED) return false;
  try {
    const probe = spawnSync(OPENCODE_BIN, ['--version'], { encoding: 'utf8', timeout: 4000 });
    return probe.status === 0;
  } catch {
    return false;
  }
})();

type CoopEventKind =
  | 'input'
  | 'thinking'
  | 'output'
  | 'success'
  | 'error'
  | 'info'
  | 'contract'
  | 'metrics'
  | 'code'
  | 'history'
  | 'tests';

interface CoopEvent {
  id: string;
  kind: CoopEventKind;
  text: string;
  time: number;
  contract?: unknown;
  metrics?: SessionMetrics;
  code?: CodeManifest;
  history?: unknown[];
  tests?: unknown;
}

/** Co-op behaviour mode: build applies changes; plan is read-only analysis + proposals. */
type CoopMode = 'build' | 'plan';

interface SessionMetrics {
  model: string | null;
  provider: string | null;
  agent: string;
  mode?: CoopMode;
  tokensIn: number;
  tokensOut: number;
  tokensReasoning: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
  steps: number;
  contextTokens: number;
  contextLimit: number | null;
}

interface ProjectSession {
  projectId: string;
  workspaceDir: string;
  opencodeSessionId: string | null;
  agent: string;
  model: string | null;
  /** build (default) applies changes; plan is read-only analysis + proposals. */
  mode: CoopMode;
  metrics: SessionMetrics;
  busy: boolean;
  events: CoopEvent[];
  subscribers: Set<ServerResponse>;
  /** Last seen workspace state for detecting external (side-by-side agent) edits. */
  watch?: { contractText: string; manifestText: string; appHash: string; historyText: string; testsText: string };
  /** Local generated-app runner process state. */
  runner?: { state: RunnerState; child?: ReturnType<typeof spawn>; stopping?: boolean };
  /** Last Workers deploy/share state. */
  deploy?: DeployState;
  /** Currently running OpenCode agent child (killed on orchestrator shutdown). */
  activeOpencode?: ReturnType<typeof spawn>;
  /** Pending external app change (debounced before marking manifest ready). */
  pendingAppChange?: { hash: string; since: number };
}

const sessions = new Map<string, ProjectSession>();

function freshMetrics(agent: string): SessionMetrics {
  return {
    model: null,
    provider: null,
    agent,
    tokensIn: 0,
    tokensOut: 0,
    tokensReasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: 0,
    steps: 0,
    contextTokens: 0,
    contextLimit: null,
  };
}

function safeProjectId(projectId: string): string {
  return projectId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'project';
}

const WORKSPACE_REGISTRY =
  process.env.TARASKIT_WORKSPACE_REGISTRY ?? join(dirname(WORKSPACE_ROOT), 'workspaces.json');

function readRegistryFile(path: string): Record<string, string> {
  try {
    if (!path || !existsSync(path)) return {};
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim()) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function readWorkspaceRegistry(): Record<string, string> {
  const out = readRegistryFile(LEGACY_WORKSPACE_REGISTRY);
  Object.assign(out, readRegistryFile(WORKSPACE_REGISTRY));
  return out;
}

function writeWorkspaceRegistry(registry: Record<string, string>) {
  try {
    mkdirSync(dirname(WORKSPACE_REGISTRY), { recursive: true });
    writeFileSync(WORKSPACE_REGISTRY, `${JSON.stringify(registry, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function removeFromLegacyRegistry(projectId: string) {
  try {
    if (!LEGACY_WORKSPACE_REGISTRY || !existsSync(LEGACY_WORKSPACE_REGISTRY)) return;
    const legacy = readRegistryFile(LEGACY_WORKSPACE_REGISTRY);
    if (!(projectId in legacy)) return;
    delete legacy[projectId];
    writeFileSync(LEGACY_WORKSPACE_REGISTRY, `${JSON.stringify(legacy, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function registerWorkspace(projectId: string, dir: string) {
  const registry = readWorkspaceRegistry();
  registry[projectId] = dir;
  writeWorkspaceRegistry(registry);
}

function unregisterWorkspace(projectId: string) {
  const registry = readWorkspaceRegistry();
  if (!(projectId in registry)) return;
  delete registry[projectId];
  writeWorkspaceRegistry(registry);
  removeFromLegacyRegistry(projectId);
}

function slugFromDir(dir: string): string {
  return (
    dir
      .split(/[\\/]/)
      .filter(Boolean)
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'taraskit-app'
  );
}

function uniqueProjectId(base: string, dir: string): string {
  const registry = readWorkspaceRegistry();
  let id = base;
  let suffix = 2;
  while (
    (registry[id] && resolve(registry[id]) !== resolve(dir)) ||
    (sessions.has(id) && resolve(sessions.get(id)!.workspaceDir) !== resolve(dir))
  ) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function migrateLegacyWorkspaceDir(dir: string) {
  try {
    const legacy = join(dir, '.tessera');
    const current = join(dir, '.taraskit');
    if (existsSync(legacy) && !existsSync(current)) renameSync(legacy, current);
  } catch {
    // best effort — legacy read paths still work if rename is not possible
  }
}

function workspaceFor(projectId: string): string {
  const registry = readWorkspaceRegistry();
  if (registry[projectId]) return registry[projectId];
  const current = join(WORKSPACE_ROOT, safeProjectId(projectId));
  if (existsSync(current)) return current;
  if (LEGACY_WORKSPACE_ROOT) {
    const legacy = join(LEGACY_WORKSPACE_ROOT, safeProjectId(projectId));
    if (existsSync(legacy)) return legacy;
  }
  return current;
}

function sessionFile(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'coop-session.json');
}

function persistSession(session: ProjectSession) {
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    writeFileSync(
      sessionFile(session),
      `${JSON.stringify(
        {
          opencodeSessionId: session.opencodeSessionId,
          agent: session.agent,
          model: session.model,
          mode: session.mode,
          metrics: session.metrics,
          events: session.events.slice(-120),
        },
        null,
        2,
      )}\n`,
    );
  } catch {
    // persistence is best-effort
  }
}

function sessionFor(projectId: string): ProjectSession {
  let session = sessions.get(projectId);
  if (!session) {
    const workspaceDir = workspaceFor(projectId);
    migrateLegacyWorkspaceDir(workspaceDir);
    session = {
      projectId,
      workspaceDir,
      opencodeSessionId: null,
      agent: COOP_AGENT,
      model: DEFAULT_MODEL || null,
      mode: 'build',
      metrics: freshMetrics(COOP_AGENT),
      busy: false,
      events: [],
      subscribers: new Set(),
    };
    try {
      const file = join(workspaceDir, '.taraskit', 'coop-session.json');
      if (existsSync(file)) {
        const stored = JSON.parse(readFileSync(file, 'utf8')) as {
          opencodeSessionId?: string | null;
          agent?: string;
          model?: string | null;
          mode?: CoopMode;
          metrics?: Partial<SessionMetrics>;
          events?: CoopEvent[];
        };
        if (typeof stored.opencodeSessionId === 'string') session.opencodeSessionId = stored.opencodeSessionId;
        if (typeof stored.agent === 'string' && stored.agent) session.agent = stored.agent;
        if (typeof stored.model === 'string' && stored.model) session.model = stored.model;
        if (stored.mode === 'build' || stored.mode === 'plan') session.mode = stored.mode;
        if (stored.metrics && typeof stored.metrics === 'object') {
          session.metrics = { ...freshMetrics(session.agent), ...stored.metrics, agent: session.agent };
        }
        if (Array.isArray(stored.events)) session.events = stored.events;
      }
    } catch {
      // ignore corrupt session files
    }
    session.metrics.mode = session.mode;
    session.watch = snapshotWatchState(session);
    sessions.set(projectId, session);
  }
  return session;
}

function readTextIfExists(path: string): string {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  } catch {
    return '';
  }
}

function snapshotWatchState(session: ProjectSession): {
  contractText: string;
  manifestText: string;
  appHash: string;
  historyText: string;
  testsText: string;
} {
  return {
    contractText: readTextIfExists(contractPath(session)),
    manifestText: readTextIfExists(codeManifestPath(session)),
    appHash: appContentFingerprint(session),
    historyText: readTextIfExists(historyPath(session)),
    testsText: readTextIfExists(testsPath(session)),
  };
}

function emit(
  session: ProjectSession,
  kind: CoopEventKind,
  text: string,
  extra?: { contract?: unknown; metrics?: SessionMetrics; code?: CodeManifest; history?: unknown[]; tests?: unknown },
) {
  const event: CoopEvent = {
    id: randomUUID(),
    kind,
    text,
    time: Date.now(),
    ...(extra?.contract !== undefined ? { contract: extra.contract } : {}),
    ...(extra?.metrics !== undefined ? { metrics: extra.metrics } : {}),
    ...(extra?.code !== undefined ? { code: extra.code } : {}),
    ...(extra?.history !== undefined ? { history: extra.history } : {}),
    ...(extra?.tests !== undefined ? { tests: extra.tests } : {}),
  };
  session.events.push(event);
  if (session.events.length > 400) session.events.splice(0, session.events.length - 400);
  persistSession(session);
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  session.subscribers.forEach((subscriber) => {
    try {
      subscriber.write(payload);
    } catch {
      // closed
    }
  });
}

function emitMetrics(session: ProjectSession) {
  emit(session, 'metrics', 'metrics', { metrics: session.metrics });
}

/** Switch the Co-op session between build (apply changes) and plan (read-only). */
function applySessionMode(session: ProjectSession, mode: CoopMode) {
  session.mode = mode;
  session.metrics.mode = mode;
  persistSession(session);
  emitMetrics(session);
}

const wait = (ms: number) => new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms));

/* --------------------------------------------------------------------------
   Workspace: contract + generated opencode.jsonc + .opencode symlink
   -------------------------------------------------------------------------- */

const TARASKIT_COMMANDS = {
  "code": {
    "description": "TarasKit /code \u2014 update app/ in place from the blueprint",
    "agent": "taraskit-coop",
    "template": "Run the TarasKit /code workflow now.\\n1. Read the blueprint with the taraskit MCP tools: get_project, compile, get_changes.\\n2. Compare with app/ and app/code-map.json. Update app/ IN PLACE \u2014 never delete app/ or rewrite unrelated files; preserve working code, structure, comments and code-only work.\\n3. Implement changed blocks/system/model/design/tests/config from the blueprint. Keep every code file owned by a block in app/code-map.json and refresh line ranges.\\n4. Run validate + compile and the generated app tests if present.\\n5. Report files created, changed or left untouched, and any conflicts. Do not edit .taraskit/project.json by hand."
  },
  "validate": {
    "description": "TarasKit /validate \u2014 validate and compile the blueprint",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tools validate and compile on .taraskit/project.json. Report every error or warning. Fix issues you introduced through the MCP tools; do not edit app/ code unless asked."
  },
  "compile": {
    "description": "TarasKit /compile \u2014 compile the blueprint and summarize it",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tool compile on .taraskit/project.json. Summarize the target, strategy, blocks, connections, constraints and model. Do not edit app/ code."
  },
  "tests": {
    "description": "TarasKit /tests \u2014 run blueprint + generated app tests",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tool run_tests and run the generated app tests (node --test app/tests/*.test.mjs if present). Report pass/fail details and fix failures via the blueprint tools and app/ in place. Do not delete app/."
  },
  "blocks": {
    "description": "TarasKit /blocks \u2014 list blocks, connections, constraints and model",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tools list_blocks and get_project. Show the block graph, connections, constraints and a short App Model summary. Do not edit files."
  },
  "context": {
    "description": "TarasKit /context \u2014 show current blueprint context",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tools get_project and compile. Summarize the brief, blocks, model, tests, design direction and config so I can steer the next change. Do not edit files."
  },
  "commit": {
    "description": "TarasKit /commit \u2014 commit a blueprint snapshot",
    "agent": "taraskit-coop",
    "template": "Use the taraskit MCP tool commit_snapshot with a short message describing the current blueprint state. Report the commit id/message. Do not edit app/ code."
  }
} as const;

function ensureWorkspace(session: ProjectSession) {
  const dir = session.workspaceDir;
  migrateLegacyWorkspaceDir(dir);
  mkdirSync(join(dir, '.taraskit'), { recursive: true }); mkdirSync(join(dir, 'app'), { recursive: true });
  const link = join(dir, '.opencode');
  if (!existsSync(link)) {
    try {
      symlinkSync(join(REPO_ROOT, '.opencode'), link, 'dir');
    } catch {
      // symlink may fail on some filesystems; agents can still be provided globally
    }
  }
  // Portable workspaces (a published repo that carries the MCP server in app/taraskit-mcp)
  // use relative paths so the configs stay cloneable; generated per-project workspaces
  // keep absolute paths because the server lives in the TarasKit install.
  const portable = existsSync(join(dir, 'app', 'taraskit-mcp', 'dist', 'server.js'));
  const mcpServerRef = portable ? 'app/taraskit-mcp/dist/server.js' : MCP_SERVER;
  const contractRef = portable ? '.taraskit/project.json' : join(dir, '.taraskit', 'project.json');

  const configPath = join(dir, 'opencode.jsonc');
  const config = {
    $schema: 'https://opencode.ai/config.json',
    default_agent: 'taraskit-coop',
    mcp: {
      servers: {
        taraskit: {
          type: 'local',
          command: ['node', mcpServerRef],
          cwd: '.',
          environment: { TARASKIT_PROJECT_FILE: contractRef },
        },
      },
    },
    commands: TARASKIT_COMMANDS,
  };
  // Portable repos keep their own committed opencode.jsonc; generated workspaces refresh it.
  if (!portable || !existsSync(configPath)) {
    writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  }

  // Generic MCP config for any MCP-capable coding agent harness (Claude Code, Cursor, Codex, …).
  // Developer-owned: write it once when missing, never overwrite an existing file.
  const mcpPath = join(dir, '.mcp.json');
  if (!existsSync(mcpPath)) {
    const mcpConfig = {
      mcpServers: {
        taraskit: {
          command: 'node',
          args: [mcpServerRef],
          env: { TARASKIT_PROJECT_FILE: contractRef },
        },
      },
    };
    writeFileSync(mcpPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);
  }

  // Workspace guide for external harnesses (do not overwrite a developer's AGENTS.md).
  const guidePath = join(dir, 'AGENTS.md');
  if (!existsSync(guidePath)) {
    writeFileSync(
      guidePath,
      [
        '# TarasKit workspace — agent guide',
        '',
        'You are working in a TarasKit workspace. Act as the TarasKit Co-op: speak naturally,',
        'treat the blueprint as the source of truth, and use the `taraskit` MCP server for every',
        'blueprint change. Load `.opencode/skills/block-reference/SKILL.md` before editing blocks.',
        '',
        '## Non-negotiables',
        '- Blueprint: `.taraskit/project.json`. Never edit it by hand — use the `taraskit` MCP tools.',
        '- Code: `app/` (one whole project). Update IN PLACE; never delete `app/` or rebuild from scratch; preserve unrelated code, structure and comments.',
        '- `app/code-map.json` maps every block id to files + 1-based line ranges; keep it refreshed.',
        '- Design/UI: the selected design direction must mirror the real UI; no generic dashboard/board/form unless the app really is one.',
        '- Tests: project-specific cases via `set_tests`; generated app tests live in `app/tests/*.test.mjs`.',
        '- One writer at a time per workspace. TarasKit Studio + orchestrator watch `.taraskit/project.json` and `app/` for live sync.',
        '',
        '## MCP tools (`taraskit` server)',
        'get_project, get_spec, get_changes, update_app, set_model, set_tests, set_design_directions,',
        'list_blocks, add_block, update_block, add_modifier, remove_block, connect_blocks, remove_connection,',
        'add_constraint, remove_constraint, set_runtime, validate, compile, run_tests, commit_snapshot.',
        '',
        '## Commands / behaviours',
        '- `/code` (or “update/scaffold the app”): read the blueprint (`get_project`, `compile`, `get_changes`), update `app/` in place, refresh `app/code-map.json`, run `validate` + `compile` + app tests, report files touched. Never delete `app/`.',
        '- `/validate`: validate + compile via MCP.',
        '- `/compile`: compile via MCP and summarize target/blocks/model.',
        '- `/tests`: run tests via MCP / `node --test` and fix failures in place.',
        '- `/blocks`, `/context`, `/commit`: list blocks, show context, commit a snapshot via MCP.',
        '- Natural language: use the MCP tools directly. If the blueprint is ambiguous, ask instead of guessing.',
        '',
        '## Workflow',
        '1. Read: `get_project`, `compile`, `get_changes`.',
        '2. Change the blueprint through MCP tools; `validate` + `compile`.',
        '3. Update `app/` in place; refresh `app/code-map.json`.',
        '4. Blueprint changed but code did not → **Code not aligned** until `/code` runs (or `npm run align` marks metadata aligned without touching code).',
        '5. Report what changed; keep workspace git commits meaningful.',
        '',
      ].join('\n'),
    );
  }
  ensureGitWorkspace(session);
}

const GIT_BIN = process.env.TARASKIT_GIT_BIN ?? 'git';
const GITIGNORE_LINES = [
  '.taraskit/coop-session.json',
  '.taraskit/write.lock',
  '.taraskit/app-tests.json',
  'node_modules/',
  '.env',
  '.env.*',
  '*.local',
  '.DS_Store',
];

function runGit(dir: string, args: string[]) {
  try {
    return spawnSync(GIT_BIN, args, { cwd: dir, encoding: 'utf8', timeout: 15000 });
  } catch {
    return null;
  }
}

/** Each project workspace is its own git repo; the orchestrator auto-commits AI/codegen changes. */
function ensureGitWorkspace(session: ProjectSession): boolean {
  try {
    const dir = session.workspaceDir;
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, '.git'))) {
      const init = runGit(dir, ['init', '-q']);
      if (!init || init.status !== 0) return false;
      runGit(dir, ['config', 'user.name', 'TarasKit AI']);
      runGit(dir, ['config', 'user.email', 'taraskit@local']);
    }
    const ignorePath = join(dir, '.gitignore');
    const existing = existsSync(ignorePath) ? readFileSync(ignorePath, 'utf8') : '';
    const missing = GITIGNORE_LINES.filter((line) => !existing.split(/\r?\n/).includes(line));
    if (!existsSync(ignorePath)) writeFileSync(ignorePath, `${GITIGNORE_LINES.join('\n')}\n`);
    else if (missing.length) writeFileSync(ignorePath, `${existing.replace(/\s*$/, '')}\n${missing.join('\n')}\n`);
    return true;
  } catch {
    return false;
  }
}

function hasGitHead(dir: string): boolean {
  const result = runGit(dir, ['rev-parse', '--verify', 'HEAD']);
  return Boolean(result && result.status === 0);
}

/** Commit every workspace change (if any) with a message; best-effort, never throws. */
function gitCommitWorkspace(session: ProjectSession, message: string): boolean {
  try {
    const dir = session.workspaceDir;
    if (!ensureGitWorkspace(session)) return false;
    const add = runGit(dir, ['add', '-A']);
    if (!add || add.status !== 0) return false;
    const status = runGit(dir, ['status', '--porcelain']);
    if (!status || !status.stdout.trim()) return false;
    const clean = message.replace(/\s+/g, ' ').trim().slice(0, 120) || 'chore: update workspace';
    const commit = runGit(dir, ['commit', '-q', '-m', clean]);
    return Boolean(commit && commit.status === 0);
  } catch {
    return false;
  }
}

function contractPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'project.json');
}

function historyPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'history.jsonl');
}

function testsPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'tests.json');
}

function appTestsPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'app-tests.json');
}

function readAppTestRun(session: ProjectSession): AppTestRun | null {
  try {
    const path = appTestsPath(session);
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf8')) as AppTestRun;
  } catch {
    return null;
  }
}

function writeAppTestRun(session: ProjectSession, run: AppTestRun) {
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    writeFileSync(appTestsPath(session), `${JSON.stringify(run, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function pseudocodePath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'pseudocode.json');
}

/** Per-file pseudocode cache (`.taraskit/pseudocode.json`); entries stay until regenerated. */
function readPseudocode(session: ProjectSession): PseudocodeMap {
  try {
    const path = pseudocodePath(session);
    if (!existsSync(path)) return {};
    const raw = JSON.parse(readFileSync(path, 'utf8')) as { files?: PseudocodeMap } | PseudocodeMap;
    const source =
      raw && typeof raw === 'object' && 'files' in raw && raw.files && typeof raw.files === 'object'
        ? raw.files
        : (raw as PseudocodeMap);
    const map: PseudocodeMap = {};
    for (const [file, entry] of Object.entries(source ?? {})) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Partial<PseudocodeEntry>;
      if (typeof item.text !== 'string') continue;
      map[file] = {
        text: item.text,
        sourceHash: typeof item.sourceHash === 'string' ? item.sourceHash : '',
        generatedAt: typeof item.generatedAt === 'number' ? item.generatedAt : 0,
        engine: item.engine === 'ai' ? 'ai' : 'scripted',
      };
    }
    return map;
  } catch {
    return {};
  }
}

function writePseudocode(session: ProjectSession, map: PseudocodeMap) {
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    writeFileSync(pseudocodePath(session), `${JSON.stringify({ files: map }, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function writeContract(session: ProjectSession, contract: unknown) {
  ensureWorkspace(session);
  const text = `${JSON.stringify(contract, null, 2)}\n`;
  writeFileSync(contractPath(session), text);
  if (session.watch) session.watch.contractText = text;
  else session.watch = snapshotWatchState(session);
  // First contract write in a workspace creates the initial git commit.
  if (!hasGitHead(session.workspaceDir)) {
    gitCommitWorkspace(session, 'chore: initial TarasKit workspace + brief');
  }
}

function readContract(session: ProjectSession): unknown | null {
  const path = contractPath(session);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function readHistoryEntries(session: ProjectSession): unknown[] {
  const path = historyPath(session);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function appendHistoryEntry(session: ProjectSession, entry: unknown) {
  mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
  const id = entry && typeof entry === 'object' ? (entry as { id?: unknown }).id : undefined;
  if (typeof id === 'string' && id) {
    const exists = readHistoryEntries(session).some((existing) => (existing as { id?: unknown })?.id === id);
    if (exists) {
      if (session.watch) session.watch.historyText = readTextIfExists(historyPath(session));
      return;
    }
  }
  appendFileSync(historyPath(session), `${JSON.stringify(entry)}\n`);
  if (session.watch) session.watch.historyText = readTextIfExists(historyPath(session));
}

function readTests(session: ProjectSession): unknown | null {
  const path = testsPath(session);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeTests(session: ProjectSession, payload: unknown) {
  mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
  const text = `${JSON.stringify(payload, null, 2)}\n`;
  writeFileSync(testsPath(session), text);
  if (session.watch) session.watch.testsText = text;
}

function defaultContract(name: string): any {
  const title = (name || 'Untitled project').trim().slice(0, 60) || 'Untitled project';
  return {
    schemaVersion: '0.1.0',
    brief: { idea: `${title} — a new TarasKit project.`, problem: '', audience: '', directionCount: 3 },
    app: {
      title,
      kicker: 'New project',
      headline: `Welcome to ${title}.`,
      description: 'Describe the app you want to build with your coding agent — it will fill this blueprint from the brief.',
      ctaLabel: 'Get started',
      formTitle: 'Get started',
      submitLabel: 'Submit',
      successTitle: 'All set.',
      successBody: 'Thanks {name} — your reference is {reference}.',
      itemsLabel: 'Items',
      items: [{ id: 'item-1', title: 'First item', subtitle: 'Describe this option', meta: 'Available', price: 0, capacity: 10 }],
      fields: [
        { id: 'name', label: 'Your name', type: 'text', placeholder: 'Maya Chen', required: true },
        { id: 'email', label: 'Email', type: 'email', placeholder: 'maya@example.com', required: true },
        { id: 'item', label: 'Item', type: 'select', required: true, options: ['First item'] },
      ],
      storage: { collection: 'records', label: 'records saved', unit: 'records', seedCount: 0 },
      processing: {
        verb: 'save',
        summary: 'Validates the form and writes a record.',
        rules: ['Required fields must be filled.'],
        priceFromItem: false,
        capacityFromItem: true,
        referencePrefix: 'TS',
      },
      io: { inbound: 'Web form', outbound: 'Confirmation', outboundDetail: 'Sent after a successful submission.' },
      output: { kind: 'confirmation', label: 'Confirmation card' },
      theme: 'clay',
      motif: 'spark',
      tags: ['new', 'draft'],
    },
    blocks: { custom: [], overrides: {}, enabled: {}, removed: [] },
    tuning: { performance: 50, speed: 50, reliability: 50, concurrency: 50, cost: 50, security: 50, observability: 50, consistency: 50 },
    design: {
      designId: 'workbench',
      hints: { accent: null, background: null, text: null, surface: null, inspiration: [] },
      directions: [],
      references: [],
    },
    config: [],
    tests: { cases: [], runMode: 'demand' },
    context: { attachments: [], links: [] },
  };
}

function listWorkspaceProjects(): {
  projectId: string;
  title: string;
  updatedAt: number;
  workspaceDir: string;
  contract: unknown;
}[] {
  const out: {
    projectId: string;
    title: string;
    updatedAt: number;
    workspaceDir: string;
    contract: unknown;
  }[] = [];
  const seen = new Set<string>();
  const candidates = new Map<string, string>();
  for (const [projectId, dir] of Object.entries(readWorkspaceRegistry())) {
    if (!candidates.has(projectId)) candidates.set(projectId, dir);
  }
  for (const root of [LEGACY_WORKSPACE_ROOT, WORKSPACE_ROOT]) {
    if (!root || !existsSync(root)) continue;
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (!candidates.has(entry.name)) candidates.set(entry.name, join(root, entry.name));
      }
    } catch {
      // ignore unreadable workspace root
    }
  }
  for (const [projectId, dir] of candidates) {
    if (seen.has(projectId)) continue;
    const file = [join(dir, '.taraskit', 'project.json'), join(dir, '.tessera', 'project.json')].find((candidate) =>
      existsSync(candidate),
    );
    if (!file) continue;
    try {
      const contract = JSON.parse(readFileSync(file, 'utf8'));
      const title = String(
        (contract as any)?.brief?.name || (contract as any)?.app?.title || projectId,
      );
      out.push({
        projectId,
        title,
        updatedAt: statSync(file).mtimeMs,
        workspaceDir: dir,
        contract,
      });
      seen.add(projectId);
    } catch {
      // skip corrupt workspace
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/* --------------------------------------------------------------------------
   App-code generation (builder agent / scripted fallback)
   -------------------------------------------------------------------------- */


function codeDirPath(session: ProjectSession): string {
  return join(session.workspaceDir, 'app');
}

function codeManifestPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'code.json');
}

function alignedContractPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'aligned-contract.json');
}

function readAlignedContract(session: ProjectSession): any | null {
  try {
    const path = alignedContractPath(session);
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeAlignedContract(session: ProjectSession, contract: unknown) {
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    writeFileSync(alignedContractPath(session), `${JSON.stringify(contract, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function readCodeManifest(session: ProjectSession): CodeManifest {
  try {
    const path = codeManifestPath(session);
    if (!existsSync(path)) return { status: 'none', files: [] };
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as CodeManifest;
    if (
      parsed &&
      (parsed.status === 'none' || parsed.status === 'generating' || parsed.status === 'ready' || parsed.status === 'error')
    ) {
      return {
        ...parsed,
        files: Array.isArray(parsed.files) ? parsed.files : [],
        ...(parsed.blockMap && typeof parsed.blockMap === 'object' ? { blockMap: parsed.blockMap } : {}),
      };
    }
  } catch {
    // fall through
  }
  return { status: 'none', files: [] };
}

function writeCodeManifest(session: ProjectSession, manifest: CodeManifest, options: { keepBaseline?: boolean } = {}) {
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    let next: CodeManifest = manifest;
    // A ready manifest normally stamps the current app/ as the aligned baseline.
    // Watcher updates pass keepBaseline so code-only edits stay visible as drift.
    if (manifest.status === 'ready' && (!options.keepBaseline || !manifest.appHash)) {
      const snapshot = appSnapshot(session);
      if (snapshot.hash) {
        next = {
          ...manifest,
          appHash: snapshot.hash,
          baselineFiles: snapshot.files,
        };
        delete next.codeOnlyEdits;
      }
    } else if (manifest.status === 'ready' && manifest.appHash && manifest.appHash === appSnapshot(session).hash) {
      next = { ...manifest };
      delete next.codeOnlyEdits;
    }
    const text = `${JSON.stringify(next, null, 2)}\n`;
    writeFileSync(codeManifestPath(session), text);
    if (session.watch) {
      session.watch.manifestText = text;
      session.watch.appHash = appContentFingerprint(session);
    } else {
      session.watch = snapshotWatchState(session);
    }
  } catch {
    // best effort
  }
}

/** Content hash + per-file hashes of the generated app folder. */
function appSnapshot(session: ProjectSession): { hash: string; files: Record<string, string> } {
  const dir = codeDirPath(session);
  const files = listAppFiles(dir);
  if (!files.length) return { hash: '', files: {} };
  let hash = 0x811c9dc5;
  const map: Record<string, string> = {};
  for (const file of files) {
    let content = '';
    try {
      content = readFileSync(join(dir, file.path), 'utf8');
    } catch {
      content = '';
    }
    const text = `${file.path}:${content}`;
    let fileHash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      hash ^= code;
      hash = Math.imul(hash, 0x01000193) >>> 0;
      fileHash ^= code;
      fileHash = Math.imul(fileHash, 0x01000193) >>> 0;
    }
    map[file.path] = fileHash.toString(36).padStart(7, '0');
  }
  return { hash: hash.toString(36).padStart(7, '0'), files: map };
}

/** Content hash of the generated app folder — detects code written during a chat run. */
function appContentFingerprint(session: ProjectSession): string {
  return appSnapshot(session).hash;
}

/** Files changed in app/ since the manifest's aligned baseline (empty when aligned or no baseline). */
function codeDriftFiles(session: ProjectSession, manifest: CodeManifest): string[] {
  if (manifest.status !== 'ready' || !manifest.appHash) return [];
  const snapshot = appSnapshot(session);
  if (snapshot.hash === manifest.appHash) return [];
  const baseline = manifest.baselineFiles;
  if (!baseline) return ['app/'];
  const changed: string[] = [];
  for (const [path, hash] of Object.entries(snapshot.files)) {
    if (baseline[path] !== hash) changed.push(path);
  }
  for (const path of Object.keys(baseline)) {
    if (!(path in snapshot.files)) changed.push(path);
  }
  return changed.sort();
}

function listAppFiles(root: string, base = root, out: { path: string; size: number }[] = []): { path: string; size: number }[] {
  if (!existsSync(root)) return out;
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.') || entry.name === 'code-map.json') continue;
      if (entry.isDirectory() && entry.name === 'dist') continue;
      const full = join(root, entry.name);
      if (entry.isDirectory()) listAppFiles(full, base, out);
      else if (entry.isFile()) {
        try {
          out.push({ path: full.slice(base.length + 1).split('\\').join('/'), size: statSync(full).size });
        } catch {
          // skip unreadable file
        }
      }
      if (out.length >= 2000) break;
    }
  } catch {
    // ignore unreadable directory
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Read app/code-map.json (block id → file locations) written by the builder or scripted fallback. */
function readBlockMap(session: ProjectSession): Record<string, CodeBlockLocation[]> | undefined {
  const path = join(codeDirPath(session), 'code-map.json');
  if (!existsSync(path)) return undefined;
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    const source = raw && typeof raw === 'object' && (raw as any).blocks && typeof (raw as any).blocks === 'object'
      ? (raw as any).blocks
      : raw;
    const validFiles = new Set(listAppFiles(codeDirPath(session)).map((file) => file.path));
    const map: Record<string, CodeBlockLocation[]> = {};
    for (const [blockId, entries] of Object.entries(source ?? {})) {
      if (!Array.isArray(entries)) continue;
      const locations: CodeBlockLocation[] = [];
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const file = String((entry as any).file ?? '')
          .replace(/^\.?\/?app\//, '')
          .replace(/^\.\//, '');
        const start = Math.max(1, Math.round(Number((entry as any).start ?? (entry as any).line ?? 1)) || 1);
        const end = Math.max(start, Math.round(Number((entry as any).end ?? start)) || start);
        if (!file || !validFiles.has(file)) continue;
        const symbol = typeof (entry as any).symbol === 'string' ? (entry as any).symbol.slice(0, 80) : undefined;
        locations.push({ file, start, end, ...(symbol ? { symbol } : {}) });
      }
      if (locations.length) map[blockId] = locations.slice(0, 200);
    }
    return Object.keys(map).length ? map : undefined;
  } catch {
    return undefined;
  }
}

const PROJECT_LEVEL_FILES = new Set([
  'README.md',
  'code-map.json',
  'package.json',
  'package-lock.json',
  'wrangler.jsonc',
  'wrangler.toml',
  'tsconfig.json',
  '.gitignore',
]);

/** Files that no block claims in code-map (excluding project-level docs/config). */
function computeOrphanFiles(
  files: { path: string }[],
  blockMap: Record<string, CodeBlockLocation[]> | undefined,
): string[] {
  const mapped = new Set<string>();
  Object.values(blockMap ?? {}).forEach((locations) => {
    (locations ?? []).forEach((location) => mapped.add(location.file));
  });
  return files
    .map((file) => file.path)
    .filter((path) => !mapped.has(path) && !PROJECT_LEVEL_FILES.has(path) && !path.endsWith('/package.json') && !path.endsWith('/wrangler.jsonc'));
}

function isRichModel(contract: any): boolean {
  const model = contract?.blocks?.model;
  if (!model || typeof model !== 'object') return false;
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
  return (
    count(model.entities) > 1 ||
    count(model.flows) > 1 ||
    count(model.views) > 1 ||
    count(model.roles) > 1 ||
    count(model.jobs) > 0
  );
}

/** Builder time budget: complex projects (system blocks / rich model) get a longer run. */
function buildTimeoutFor(contract: any): number {
  const configured = Number(process.env.TARASKIT_BUILD_TIMEOUT_MS ?? 0);
  if (configured > 0) return configured;
  return systemBlocksOf(contract).length > 0 || isRichModel(contract) ? 900000 : 600000;
}

/** Model node key ("entity:tasks", "flow:create_task", …) → code locations from its owning block. */
function deriveModelMap(
  contract: any,
  blockMap: Record<string, CodeBlockLocation[]> | undefined,
): Record<string, CodeBlockLocation[]> | undefined {
  const model = contract?.blocks?.model;
  if (!model || !blockMap) return undefined;
  const custom: any[] = Array.isArray(contract?.blocks?.custom) ? contract.blocks.custom : [];
  const customRoot = (predicate: (block: any) => boolean) =>
    custom.find((block) => block && !block.parent && predicate(block))?.id as string | undefined;
  const storeId = customRoot((b) => b.kind === 'store') ?? (blockMap.storage ? 'storage' : undefined);
  const processorId =
    customRoot((b) => b.kind === 'processor') ??
    (blockMap.processing ? 'processing' : custom.find((b) => b?.kind === 'processor')?.id);
  const interfaceId =
    customRoot((b) => b.kind === 'interface' && (!b.audience || b.audience === 'human')) ??
    (blockMap.ui ? 'ui' : undefined);
  const authId =
    custom.find((b) => b?.kind === 'modifier' && (/auth/i.test(String(b.id)) || /auth/i.test(String(b.label ?? ''))))?.id ??
    (blockMap.auth ? 'auth' : processorId);
  const queueId =
    custom.find((b) => b?.kind === 'modifier' && (/queue/i.test(String(b.id)) || /queue/i.test(String(b.label ?? ''))))?.id ??
    (blockMap.queue ? 'queue' : processorId);
  const locationsFor = (blockId: string | undefined) => (blockId ? blockMap[blockId] ?? [] : []);
  const map: Record<string, CodeBlockLocation[]> = {};
  const add = (key: string, blockId: string | undefined) => {
    const locations = locationsFor(blockId);
    if (locations.length) map[key] = locations.slice(0, 12);
  };
  (model.entities ?? []).forEach((entry: any) => add(`entity:${entry.id}`, storeId));
  (model.flows ?? []).forEach((entry: any) => add(`flow:${entry.id}`, processorId));
  (model.views ?? []).forEach((entry: any) => add(`view:${entry.id}`, interfaceId));
  (model.roles ?? []).forEach((entry: any) => add(`role:${entry.id}`, authId));
  (model.jobs ?? []).forEach((entry: any) => add(`job:${entry.id}`, queueId));
  (model.integrations ?? []).forEach((entry: any) => add(`integration:${entry.id}`, processorId));
  return Object.keys(map).length ? map : undefined;
}

/** Store the derived model map in app/code-map.json alongside the block map. */
function syncModelMap(
  session: ProjectSession,
  contract: any,
  blockMap: Record<string, CodeBlockLocation[]> | undefined,
): Record<string, CodeBlockLocation[]> | undefined {
  const modelMap = deriveModelMap(contract, blockMap);
  if (!modelMap || !blockMap) return modelMap;
  try {
    const path = join(codeDirPath(session), 'code-map.json');
    const raw = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    const blocks =
      raw && typeof raw === 'object' && (raw as any).blocks && typeof (raw as any).blocks === 'object'
        ? (raw as any).blocks
        : raw;
    writeFileSync(path, `${JSON.stringify({ blocks, model: modelMap }, null, 2)}\n`);
  } catch {
    // best effort — manifest still carries the modelMap
  }
  return modelMap;
}

/* --------------------------------------------------------------------------
   Local generated-app runner (Node harness: real Worker + D1 + static frontend)
   -------------------------------------------------------------------------- */

const RUNNER_SCRIPT = join(REPO_ROOT, 'orchestrator', 'runner.mjs');

function runnerRuntime(session: ProjectSession): NonNullable<ProjectSession['runner']> {
  if (!session.runner) {
    session.runner = { state: { status: 'stopped', logs: [] } };
  }
  return session.runner;
}

function runnerStateOf(session: ProjectSession): RunnerState {
  const state = session.runner?.state ?? { status: 'stopped' as const, logs: [] };
  return { ...state, logs: state.logs.slice(-200) };
}

function appendRunnerLog(session: ProjectSession, stream: RunnerLogLine['stream'], text: string) {
  const runtime = runnerRuntime(session);
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  for (const line of lines) {
    runtime.state.logs.push({ time: Date.now(), stream, text: line.slice(0, 500) });
  }
  if (runtime.state.logs.length > 600) runtime.state.logs.splice(0, runtime.state.logs.length - 600);
}

function parentAppDir(rel: string): string {
  const index = rel.lastIndexOf('/');
  return index >= 0 ? rel.slice(0, index) : '';
}

function joinAppPath(dir: string, file: string): string {
  const clean = file.replace(/^\.\//, '');
  if (!dir || dir === '.') return clean;
  if (clean.startsWith(`${dir}/`)) return clean;
  return `${dir}/${clean}`;
}

interface RunTargets {
  mode: 'node' | 'command' | 'wrangler';
  appDir: string;
  workerRel: string;
  frontendRel: string | null;
  schemaRel: string | null;
  localD1Rel: string | null;
  wranglerRel: string | null;
  command: string;
  env: Record<string, string>;
  configSource: string;
}

function readJsonFile(path: string): any | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function findRunnerTargets(session: ProjectSession): RunTargets | { error: string } {
  const appDir = codeDirPath(session);
  const files = listAppFiles(appDir).map((file) => file.path);
  if (!files.length) return { error: 'No app code yet — run /code in AI Co-op (or `taraskit code`) first.' };

  // Optional project run config: app/run.json (flexible run config) overrides auto-detection.
  const runJsonPath = join(appDir, 'run.json');
  let runConfig: any = null;
  if (files.includes('run.json') && existsSync(runJsonPath)) {
    try {
      runConfig = JSON.parse(readFileSync(runJsonPath, 'utf8'));
    } catch {
      return { error: 'app/run.json is not valid JSON.' };
    }
    if (!runConfig || typeof runConfig !== 'object' || Array.isArray(runConfig)) {
      return { error: 'app/run.json must be a JSON object.' };
    }
  }
  const configSource = runConfig ? 'run.json' : 'auto';

  const pkgPath = join(appDir, 'package.json');
  const pkg = files.includes('package.json') && existsSync(pkgPath) ? readJsonFile(pkgPath) : null;
  const pkgScripts = pkg && typeof pkg.scripts === 'object' && pkg.scripts ? (pkg.scripts as Record<string, string>) : {};
  const startScript =
    typeof pkgScripts.start === 'string' && !/no test specified/i.test(pkgScripts.start)
      ? 'start'
      : typeof pkgScripts.dev === 'string'
        ? 'dev'
        : typeof pkgScripts.serve === 'string'
          ? 'serve'
          : '';

  const wranglerRel = files.find((path) => /(^|\/)wrangler\.(jsonc|json|toml)$/.test(path)) ?? null;
  let workerRel = '';
  if (typeof runConfig?.worker === 'string' && runConfig.worker.trim()) {
    workerRel = runConfig.worker.trim().replace(/^\.\//, '');
    if (!files.includes(workerRel)) return { error: `app/run.json worker not found: ${workerRel}` };
  } else if (wranglerRel) {
    const configDir = parentAppDir(wranglerRel);
    try {
      const text = readFileSync(join(appDir, wranglerRel), 'utf8');
      const mainMatch = text.match(/"main"\s*:\s*"([^"]+)"/) ?? text.match(/^\s*main\s*=\s*"([^"]+)"/m);
      workerRel = joinAppPath(configDir, mainMatch ? mainMatch[1] : 'worker.js');
    } catch {
      // fall through to candidate scan
    }
  }
  if (!workerRel || !files.includes(workerRel)) {
    const candidates = files.filter(
      (path) =>
        /(^|\/)(worker|server)\.(js|mjs)$/.test(path) &&
        !path.includes('frontend/') &&
        !path.includes('tests/') &&
        !path.includes('shared/'),
    );
    const score = (path: string) => {
      const dir = parentAppDir(path);
      return (
        (path.includes('backend/') ? 3 : 0) +
        (files.some((file) => file === joinAppPath(dir, 'local-d1.js')) ? 2 : 0) +
        (path === 'worker.js' ? 1 : 0)
      );
    };
    candidates.sort((a, b) => score(b) - score(a));
    workerRel = candidates[0] ?? '';
    if (workerRel && typeof pkg?.main === 'string' && files.includes(pkg.main.replace(/^\.\//, ''))) {
      // package.json main is only a hint when it points at a real worker entry.
      const mainRel = pkg.main.replace(/^\.\//, '');
      if (/(^|\/)(worker|server)\.(js|mjs)$/.test(mainRel) && !mainRel.includes('frontend/')) workerRel = mainRel;
    }
  }

  const modeArg =
    typeof runConfig?.mode === 'string' && runConfig.mode.trim()
      ? runConfig.mode.trim()
      : (process.env.TARASKIT_RUNNER_MODE ?? '').trim();
  if (modeArg && modeArg !== 'node' && modeArg !== 'command' && modeArg !== 'wrangler') {
    return { error: `app/run.json mode must be "node", "command" or "wrangler" (got "${modeArg}").` };
  }
  const command =
    typeof runConfig?.command === 'string' && runConfig.command.trim()
      ? runConfig.command.trim()
      : startScript
        ? `npm run ${startScript}`
        : '';
  let mode: RunTargets['mode'] = modeArg || 'node';
  if (!modeArg) {
    if (command && !wranglerRel && !(typeof runConfig?.worker === 'string' && runConfig.worker.trim())) mode = 'command';
    else if (!workerRel && wranglerRel) mode = 'wrangler';
  }
  if (mode === 'command' && !command) {
    return { error: 'Command mode needs a command: set app/run.json "command" or add a package.json start/dev script.' };
  }
  if (mode === 'wrangler' && !wranglerRel) {
    return { error: 'Wrangler mode needs a wrangler.jsonc in app/ (or set "mode": "node" in app/run.json).' };
  }
  if (mode === 'node' && !workerRel) {
    return { error: 'No Worker entry found in app/ — expected backend/worker.js or worker.js, or configure app/run.json.' };
  }

  const workerDir = parentAppDir(workerRel);
  let frontendRel: string | null = null;
  if (typeof runConfig?.frontend === 'string') {
    const configured = runConfig.frontend.trim().replace(/^\.\//, '').replace(/\/$/, '');
    if (configured && !configured.includes('..')) {
      frontendRel = configured === '.' ? '.' : configured;
    }
  }
  if (frontendRel === null) {
    const htmls = files.filter((path) => /(^|\/)index\.html$/.test(path));
    const preferredHtml =
      htmls.find((path) => path.startsWith('frontend/')) ?? htmls.find((path) => !path.includes('/')) ?? htmls[0];
    frontendRel = preferredHtml ? parentAppDir(preferredHtml) || '.' : null;
  }
  const schemaRel =
    typeof runConfig?.schema === 'string' && runConfig.schema.trim()
      ? runConfig.schema.trim().replace(/^\.\//, '')
      : files.find((path) => /(^|\/)schema\.sql$/i.test(path)) ?? files.find((path) => path.endsWith('.sql')) ?? null;
  const localD1Rel =
    typeof runConfig?.localD1 === 'string' && runConfig.localD1.trim()
      ? runConfig.localD1.trim().replace(/^\.\//, '')
      : files.find((path) => path === joinAppPath(workerDir, 'local-d1.js')) ??
        files.find((path) => /local-d1\.(js|mjs)$/.test(path)) ??
        null;
  const env: Record<string, string> = {};
  if (runConfig?.env && typeof runConfig.env === 'object' && !Array.isArray(runConfig.env)) {
    for (const [key, value] of Object.entries(runConfig.env)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && value !== null && value !== undefined && typeof value !== 'object') {
        env[key] = String(value);
      }
    }
  }
  return { mode, appDir, workerRel, frontendRel, schemaRel, localD1Rel, wranglerRel, command, env, configSource };
}

function freePort(): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const server = createNetServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolvePromise(port));
    });
  });
}

async function waitForRunnerHealth(
  port: number,
  session: ProjectSession,
  timeoutMs = 9000,
  mode: RunTargets['mode'] = 'node',
): Promise<boolean> {
  const started = Date.now();
  const url =
    mode === 'node' ? `http://127.0.0.1:${port}/__taraskit/health` : `http://127.0.0.1:${port}/`;
  while (Date.now() - started < timeoutMs) {
    if (!session.runner?.child) return false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);
      const response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
      clearTimeout(timer);
      if (response.status > 0 && response.status < 500) return true;
    } catch {
      // not up yet
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 180));
  }
  return false;
}

async function stopRunner(session: ProjectSession): Promise<RunnerState> {
  const runtime = session.runner;
  if (!runtime) return runnerStateOf(session);
  runtime.stopping = true;
  const child = runtime.child;
  if (child && child.exitCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    const closed = await new Promise<boolean>((resolvePromise) => {
      const timer = setTimeout(() => resolvePromise(false), 1400);
      child.once('close', () => {
        clearTimeout(timer);
        resolvePromise(true);
      });
    });
    if (!closed) {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
  }
  runtime.child = undefined;
  runtime.stopping = false;
  runtime.state = {
    ...runtime.state,
    status: 'stopped',
    port: undefined,
    url: undefined,
    apiUrl: undefined,
    startedAt: undefined,
    error: undefined,
    logs: runtime.state.logs.slice(-200),
  };
  return runnerStateOf(session);
}

function wranglerBin(appDir: string): string | null {
  const explicit = process.env.TARASKIT_WRANGLER_BIN;
  if (explicit) {
    try {
      const probe = spawnSync(explicit, ['--version'], { encoding: 'utf8', timeout: 5000 });
      if (probe.status === 0) return explicit;
    } catch {
      // ignore
    }
    return null;
  }
  const candidates = [
    join(appDir, 'node_modules', '.bin', 'wrangler'),
    join(REPO_ROOT, 'node_modules', '.bin', 'wrangler'),
    join(REPO_ROOT, 'orchestrator', 'node_modules', '.bin', 'wrangler'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    const probe = spawnSync('wrangler', ['--version'], { encoding: 'utf8', timeout: 4000 });
    if (probe.status === 0) return 'wrangler';
  } catch {
    // not installed
  }
  return null;
}

async function startRunner(session: ProjectSession): Promise<RunnerState> {
  const runtime = runnerRuntime(session);
  if (runtime.child && runtime.state.status === 'running') return runnerStateOf(session);
  if (runtime.child) await stopRunner(session);
  const targets = findRunnerTargets(session);
  if ('error' in targets) {
    runtime.state = { status: 'error', error: targets.error, logs: [] };
    return runnerStateOf(session);
  }
  const port = await freePort();
  const contract = readContract(session) as any;
  const envKeys = (Array.isArray(contract?.config) ? contract.config : [])
    .map((item: any) => (typeof item?.key === 'string' ? item.key : ''))
    .filter(Boolean);
  const args = [
    '--no-warnings',
    RUNNER_SCRIPT,
    '--app-dir',
    targets.appDir,
    '--port',
    String(port),
    '--worker',
    targets.workerRel,
    ...(targets.frontendRel ? ['--frontend', targets.frontendRel] : []),
    ...(targets.schemaRel ? ['--schema', targets.schemaRel] : []),
    ...(targets.localD1Rel ? ['--local-d1', targets.localD1Rel] : []),
    '--env-keys',
    envKeys.join(','),
  ];
  const contractEnv: Record<string, string> = {};
  for (const key of envKeys) contractEnv[key] = process.env[key] ?? '';
  const appVars: Record<string, string> = { ...contractEnv, ...targets.env };
  const baseEnv = {
    ...process.env,
    ...appVars,
    WORKER_ENV: 'local',
    PUBLIC_API_URL: '',
    PORT: String(port),
    HOST: '127.0.0.1',
  };
  runtime.state = {
    status: 'starting',
    port,
    mode: targets.mode,
    configSource: targets.configSource,
    worker: targets.workerRel || undefined,
    frontend: targets.frontendRel,
    logs: [],
  };
  runtime.stopping = false;
  appendRunnerLog(
    session,
    'system',
    `Starting generated app (${targets.mode}${targets.configSource === 'run.json' ? ' · run.json' : ''}) on http://127.0.0.1:${port} …`,
  );
  let child: ReturnType<typeof spawn>;
  try {
    if (targets.mode === 'command') {
      appendRunnerLog(session, 'system', `Command: ${targets.command}`);
      child = spawn('sh', ['-c', targets.command], {
        cwd: targets.appDir,
        env: baseEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else if (targets.mode === 'wrangler') {
      const bin = wranglerBin(targets.appDir);
      if (!bin) {
        runtime.state = {
          ...runtime.state,
          status: 'error',
          error: 'Wrangler is not installed. Install it with `npm i -g wrangler` (and sign in) or switch app/run.json to "mode": "node".',
        };
        return runnerStateOf(session);
      }
      appendRunnerLog(session, 'system', `Wrangler dev: ${targets.wranglerRel}`);
      const varFlags = Object.entries(appVars)
        .filter(([key, value]) => key && value !== '')
        .flatMap(([key, value]) => ['--var', `${key}:${value}`]);
      child = spawn(
        bin,
        [
          'dev',
          '--port',
          String(port),
          '--ip',
          '127.0.0.1',
          ...(targets.wranglerRel ? ['--config', targets.wranglerRel] : []),
          ...varFlags,
        ],
        { cwd: targets.appDir, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } else {
      child = spawn(process.execPath, args, {
        cwd: targets.appDir,
        env: baseEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }
  } catch (error) {
    runtime.state = {
      ...runtime.state,
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
    };
    return runnerStateOf(session);
  }
  runtime.child = child;
  const outRl = createInterface({ input: child.stdout });
  outRl.on('line', (line) => appendRunnerLog(session, 'stdout', line));
  const errRl = createInterface({ input: child.stderr });
  errRl.on('line', (line) => appendRunnerLog(session, 'stderr', line));
  child.on('error', (error) => {
    appendRunnerLog(session, 'stderr', error.message);
    if (!runtime.stopping) {
      runtime.state = { ...runtime.state, status: 'error', error: error.message };
    }
  });
  child.on('close', (code) => {
    runtime.child = undefined;
    outRl.close();
    errRl.close();
    if (runtime.stopping) return;
    if (runtime.state.status === 'starting' || runtime.state.status === 'running') {
      const lastError = [...runtime.state.logs].reverse().find((line) => line.stream === 'stderr')?.text;
      runtime.state = {
        ...runtime.state,
        status: code === 0 ? 'stopped' : 'error',
        port: undefined,
        url: undefined,
        apiUrl: undefined,
        error: code === 0 ? undefined : lastError ?? `Runner exited with code ${code ?? 'unknown'}`,
      };
    }
  });
  const healthy = await waitForRunnerHealth(port, session, 9000, targets.mode);
  if (healthy) {
    runtime.state = {
      ...runtime.state,
      status: 'running',
      url: `http://127.0.0.1:${port}/`,
      apiUrl: `http://127.0.0.1:${port}/api`,
      startedAt: Date.now(),
      error: undefined,
    };
  } else if (runtime.state.status === 'starting') {
    await stopRunner(session);
    runtime.state = {
      ...runtime.state,
      status: 'error',
      error: 'App runner did not become healthy in time. Check the runner logs.',
    };
  }
  return runnerStateOf(session);
}

/* --------------------------------------------------------------------------
   Generated app tests — execute app/tests/*.test.mjs against the real app code
   -------------------------------------------------------------------------- */

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseJunitResults(xml: string): AppTestResult[] {
  const results: AppTestResult[] = [];
  const seen = new Set<string>();
  const testcaseRe = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  let match: RegExpExecArray | null;
  while ((match = testcaseRe.exec(xml))) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const timeMatch = attrs.match(/\btime="([^"]*)"/);
    const label = decodeXml(nameMatch ? nameMatch[1] : 'Unnamed test');
    const baseId = `app-${label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'test'}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    const failed = /<failure\b|<error\b/.test(body);
    const skipped = /<skipped\b/.test(body);
    let detail = '';
    if (failed) {
      const msgMatch = body.match(/\bmessage="([^"]*)"/);
      const inner = body
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      detail = decodeXml(msgMatch ? msgMatch[1] : inner).slice(0, 400);
    }
    results.push({
      id,
      label,
      status: failed ? 'fail' : skipped ? 'skipped' : 'pass',
      ...(timeMatch && Number.isFinite(Number(timeMatch[1])) ? { durationMs: Math.round(Number(timeMatch[1]) * 1000) } : {}),
      ...(detail ? { detail } : {}),
    });
  }
  return results;
}

async function runAppTests(session: ProjectSession): Promise<AppTestRun> {
  const appDir = codeDirPath(session);
  const files = listAppFiles(appDir).map((file) => file.path);
  const ranAt = Date.now();
  if (!files.length) {
    return {
      ranAt,
      passed: 0,
      failed: 0,
      skipped: 0,
      results: [],
      output: '',
      command: '',
      error: 'No app code yet — run /code (or `taraskit code`) first.',
    };
  }
  const testFiles = files.filter((path) => /(^|\/)tests?\/.*\.test\.(mjs|js|cjs)$/.test(path));
  const rootPkg = files.includes('package.json') ? join(appDir, 'package.json') : '';
  let command = '';
  let args: string[] = [];
  let cwd = appDir;
  let displayCommand = '';
  if (testFiles.length) {
    args = ['--no-warnings', '--test', '--test-reporter=junit', ...testFiles];
    command = process.execPath;
    displayCommand = `node --test ${testFiles.join(' ')}`;
  } else if (rootPkg) {
    try {
      const pkg = JSON.parse(readFileSync(rootPkg, 'utf8')) as { scripts?: Record<string, string> };
      const testScript = pkg.scripts?.test;
      if (testScript && !/no test specified/i.test(testScript)) {
        command = 'npm';
        args = ['test', '--silent'];
        displayCommand = `npm test (${testScript})`;
      }
    } catch {
      // ignore invalid package.json
    }
  }
  if (!command) {
    return {
      ranAt,
      passed: 0,
      failed: 0,
      skipped: 0,
      results: [],
      output: '',
      command: '',
      error: 'No generated app tests found (expected app/tests/*.test.mjs or a package.json test script).',
    };
  }
  const result = await new Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }>((resolvePromise) => {
    // Nested `node --test` must not inherit the parent runner's child context (it would suppress output).
    const testEnv = { ...process.env, WORKER_ENV: 'test' };
    delete testEnv.NODE_TEST_CONTEXT;
    delete testEnv.NODE_TEST_REPORTER;
    const child = spawn(command, args, { cwd, env: testEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 120000);
    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 200000) stdout = stdout.slice(-200000);
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 200000) stderr = stderr.slice(-200000);
    });
    child.on('error', (error) => {
      stderr += `${error.message}\n`;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr, timedOut });
    });
  });
  const results = parseJunitResults(result.stdout);
  const output = `${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`.trim().slice(-12000);
  const failed = results.filter((entry) => entry.status === 'fail').length;
  const skipped = results.filter((entry) => entry.status === 'skipped').length;
  const passed = results.filter((entry) => entry.status === 'pass').length;
  let error: string | undefined;
  if (result.timedOut) error = 'App tests timed out after 120s.';
  else if (!results.length && result.code !== 0) error = result.stderr.trim().split('\n').slice(-4).join(' ') || `Tests exited with code ${result.code ?? 'unknown'}.`;
  else if (result.code !== 0 && failed === 0) error = `Tests exited with code ${result.code ?? 'unknown'}.`;
  const run: AppTestRun = {
    ranAt,
    passed,
    failed,
    skipped,
    results,
    output,
    command: displayCommand,
    ...(error ? { error } : {}),
  };
  writeAppTestRun(session, run);
  return run;
}

/* --------------------------------------------------------------------------
   App health strip (aligned / boot / schema / tests / orphans / git)
   -------------------------------------------------------------------------- */

async function probeRunning(url: string, timeoutMs = 700): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
    clearTimeout(timer);
    return response.status > 0;
  } catch {
    return false;
  }
}

async function computeAppHealth(session: ProjectSession): Promise<AppHealth> {
  const checkedAt = Date.now();
  const contract = readContract(session) as any;
  const manifest = readCodeManifest(session);
  let aligned: AppHealth['aligned'] = 'none';
  if (manifest.status === 'generating') aligned = 'generating';
  else if (manifest.status === 'error') aligned = 'error';
  else if (manifest.status === 'ready') {
    aligned =
      contract && manifest.contractHash && manifest.contractHash === contractFingerprint(contract) ? 'aligned' : 'stale';
  }

  const runner = session.runner?.state;
  let boot: AppHealth['boot'] = runner?.status ?? 'stopped';
  if (boot === 'running' && runner?.port) {
    const probeUrl = runner.mode === 'node' ? `http://127.0.0.1:${runner.port}/__taraskit/health` : `http://127.0.0.1:${runner.port}/`;
    if (!(await probeRunning(probeUrl))) boot = 'error';
  }

  const appDir = codeDirPath(session);
  const files = listAppFiles(appDir).map((file) => file.path);
  const targets = files.length ? findRunnerTargets(session) : null;
  const schemaRel = targets && !('error' in targets) ? targets.schemaRel : null;
  const customBlocks: any[] = Array.isArray(contract?.blocks?.custom) ? contract.blocks.custom : [];
  const modelEntities = Array.isArray(contract?.blocks?.model?.entities) ? contract.blocks.model.entities.length : 0;
  const needsSchema =
    modelEntities > 0 ||
    customBlocks.some((block) => block && (block.kind === 'store' || /database|store|sqlite|postgres/i.test(String(block.id ?? '')))) ||
    (Array.isArray(contract?.blocks?.removed) ? false : false);
  let schema: AppHealth['schema'] = 'not-required';
  if (schemaRel && files.includes(schemaRel)) schema = 'ready';
  else if (needsSchema) schema = files.length ? 'missing' : 'not-required';

  const testRun = readAppTestRun(session);
  const tests: AppHealth['tests'] = testRun
    ? {
        status: testRun.failed > 0 || testRun.error ? 'fail' : testRun.passed > 0 ? 'pass' : 'none',
        passed: testRun.passed,
        failed: testRun.failed,
        ranAt: testRun.ranAt,
      }
    : { status: 'none', passed: 0, failed: 0 };

  const blockMap = readBlockMap(session);
  const orphanFiles = manifest.orphanFiles ?? (files.length ? computeOrphanFiles(listAppFiles(appDir), blockMap) : []);
  const driftFiles = codeDriftFiles(session, manifest);

  let git: AppHealth['git'] = { state: 'no-repo' };
  if (existsSync(join(session.workspaceDir, '.git'))) {
    const status = runGit(session.workspaceDir, ['status', '--porcelain']);
    const head = runGit(session.workspaceDir, ['rev-parse', '--short', 'HEAD']);
    const last = runGit(session.workspaceDir, ['log', '-1', '--format=%s']);
    if (status && status.status === 0) {
      const dirty = Boolean(status.stdout.trim());
      git = {
        state: dirty ? 'dirty' : 'clean',
        ...(head && head.status === 0 ? { lastCommit: head.stdout.trim() } : {}),
        ...(last && last.status === 0 ? { message: last.stdout.trim() } : {}),
      };
    }
  }

  return {
    aligned,
    drift: { files: driftFiles },
    boot,
    schema,
    tests,
    orphans: { count: orphanFiles.length, files: orphanFiles.slice(0, 12) },
    git,
    checkedAt,
  };
}

/* --------------------------------------------------------------------------
   Deploy / share (Cloudflare Workers via wrangler)
   -------------------------------------------------------------------------- */

function deployStatePath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'deploy.json');
}

function readDeployState(session: ProjectSession): DeployState {
  if (session.deploy) return session.deploy;
  try {
    const path = deployStatePath(session);
    if (existsSync(path)) {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as DeployState;
      if (parsed && typeof parsed === 'object' && parsed.status) {
        session.deploy = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore corrupt deploy state
  }
  return { status: 'none' };
}

function writeDeployState(session: ProjectSession, state: DeployState) {
  session.deploy = state;
  try {
    mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
    writeFileSync(deployStatePath(session), `${JSON.stringify(state, null, 2)}\n`);
  } catch {
    // best effort
  }
}

function workerNameFor(session: ProjectSession): string {
  const contract = readContract(session) as any;
  const title = String(contract?.app?.title ?? session.projectId);
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'app';
  const suffix =
    safeProjectId(session.projectId)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(-4) || 'app';
  return `taraskit-${slug}-${suffix}`;
}

function ensureDeployWranglerConfig(session: ProjectSession, targets: RunTargets, workerName: string): string {
  if (targets.wranglerRel) return join(targets.appDir, targets.wranglerRel);
  const path = join(session.workspaceDir, '.taraskit', 'deploy-wrangler.jsonc');
  const config = {
    name: workerName,
    main: join(targets.appDir, targets.workerRel),
    compatibility_date: '2025-01-01',
    ...(targets.frontendRel
      ? { assets: { directory: targets.frontendRel === '.' ? targets.appDir : join(targets.appDir, targets.frontendRel) } }
      : {}),
  };
  mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return path;
}

async function runDeploy(session: ProjectSession): Promise<DeployState> {
  if (session.busy) {
    return { status: 'error', error: 'Project is busy — wait for the running agent to finish before deploying.' };
  }
  const contract = readContract(session) as any;
  const manifest = readCodeManifest(session);
  if (manifest.status !== 'ready' || !manifest.contractHash) {
    return { status: 'error', error: 'No generated app yet — run /code in AI Co-op (or `taraskit code`) first.' };
  }
  if (contract && manifest.contractHash !== contractFingerprint(contract)) {
    return { status: 'error', error: 'Code not aligned — run /code to align the app before sharing it.' };
  }
  const targets = findRunnerTargets(session);
  if ('error' in targets) return { status: 'error', error: targets.error };
  if (!targets.workerRel && !targets.wranglerRel) {
    return { status: 'error', error: 'This app has no Worker entry to deploy (expected wrangler.jsonc or worker.js in app/).' };
  }
  const bin = wranglerBin(targets.appDir);
  if (!bin) {
    return {
      status: 'error',
      error: 'Wrangler is not installed. Install it (`npm i -g wrangler`), sign in (`wrangler login`) or set CLOUDFLARE_API_TOKEN, then try Share again.',
    };
  }
  const whoami = spawnSync(bin, ['whoami'], { cwd: targets.appDir, encoding: 'utf8', timeout: 20000 });
  if (!whoami || whoami.status !== 0) {
    const detail = `${whoami?.stderr ?? ''} ${whoami?.stdout ?? ''}`.trim().split('\n').slice(-3).join(' ');
    return {
      status: 'error',
      error: `Wrangler is not signed in — run \`wrangler login\` or set CLOUDFLARE_API_TOKEN.${detail ? ` (${detail.slice(0, 240)})` : ''}`,
    };
  }
  const workerName = workerNameFor(session);
  const configPath = ensureDeployWranglerConfig(session, targets, workerName);
  writeDeployState(session, { status: 'deploying', workerName });
  const result = await new Promise<{ code: number | null; output: string; timedOut: boolean }>((resolvePromise) => {
    const child = spawn(bin, ['deploy', '--name', workerName, '--config', configPath], {
      cwd: targets.appDir,
      env: { ...process.env, ...targets.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 180000);
    child.stdout?.on('data', (chunk) => {
      output += chunk.toString();
      if (output.length > 200000) output = output.slice(-200000);
    });
    child.stderr?.on('data', (chunk) => {
      output += chunk.toString();
      if (output.length > 200000) output = output.slice(-200000);
    });
    child.on('error', (error) => {
      output += `${error.message}\n`;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, output, timedOut });
    });
  });
  const logs = result.output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-40);
  const urlMatch = result.output.match(/https:\/\/[a-zA-Z0-9.-]+\.workers\.dev[^\s)"']*/);
  if (result.timedOut || result.code !== 0 || !urlMatch) {
    const error = result.timedOut
      ? 'Deploy timed out after 180s.'
      : `Deploy failed${result.code !== null ? ` (exit ${result.code})` : ''}: ${logs.slice(-3).join(' ') || 'unknown error'}`;
    const state: DeployState = { status: 'error', workerName, error, logs };
    writeDeployState(session, state);
    return state;
  }
  const state: DeployState = {
    status: 'ready',
    url: urlMatch[0],
    workerName,
    deployedAt: Date.now(),
    logs,
  };
  writeDeployState(session, state);
  gitCommitWorkspace(session, `deploy: ${workerName}`);
  return state;
}

async function removeDeployment(session: ProjectSession): Promise<DeployState> {
  const current = readDeployState(session);
  if (!current.workerName) {
    writeDeployState(session, { status: 'none' });
    return { status: 'none' };
  }
  const targets = findRunnerTargets(session);
  const appDir = 'error' in targets ? codeDirPath(session) : targets.appDir;
  const bin = wranglerBin(appDir);
  if (!bin) {
    return { status: 'error', error: 'Wrangler is not installed — cannot remove the deployment.' };
  }
  const result = spawnSync(bin, ['delete', '--name', current.workerName, '--force'], {
    cwd: appDir,
    encoding: 'utf8',
    timeout: 60000,
  });
  if (!result || result.status !== 0) {
    const detail = `${result?.stderr ?? ''} ${result?.stdout ?? ''}`.trim().split('\n').slice(-2).join(' ');
    return { status: 'error', workerName: current.workerName, error: `Could not remove ${current.workerName}: ${detail || 'unknown error'}` };
  }
  const state: DeployState = { status: 'none' };
  writeDeployState(session, state);
  return state;
}

/* --------------------------------------------------------------------------
   Workspace write lock + concurrent writer guards
   -------------------------------------------------------------------------- */

interface WriteLockInfo {
  pid: number;
  childPid?: number;
  owner: string;
  tool: string;
  startedAt: number;
}

function writeLockPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.taraskit', 'write.lock');
}

function pidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readWriteLock(session: ProjectSession): WriteLockInfo | null {
  const path = writeLockPath(session);
  if (!existsSync(path)) return null;
  try {
    const lock = JSON.parse(readFileSync(path, 'utf8')) as WriteLockInfo;
    const orchestratorAlive = pidAlive(Number(lock.pid));
    const childAlive = lock.childPid ? pidAlive(Number(lock.childPid)) : false;
    if (!orchestratorAlive && !childAlive) {
      try {
        rmSync(path, { force: true });
      } catch {
        // ignore
      }
      return null;
    }
    return lock;
  } catch {
    try {
      rmSync(path, { force: true });
    } catch {
      // ignore
    }
    return null;
  }
}

function writeLockInfo(session: ProjectSession, info: WriteLockInfo) {
  mkdirSync(join(session.workspaceDir, '.taraskit'), { recursive: true });
  writeFileSync(writeLockPath(session), `${JSON.stringify(info, null, 2)}\n`);
}

/** Live `opencode` processes whose cwd is inside this project workspace (e.g. direct CLI runs). */
function workspaceOpencodeProcesses(session: ProjectSession): number[] {
  const out: number[] = [];
  try {
    const root = session.workspaceDir.replace(/\/+$/, '');
    for (const entry of readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      const pid = Number(entry);
      if (pid === process.pid) continue;
      try {
        const cwd = readlinkSync(`/proc/${pid}/cwd`);
        if (!(cwd === root || cwd.startsWith(`${root}/`))) continue;
        const cmdline = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
        if (!cmdline) continue;
        if (/(?:^|\/|\s)opencode(?:\.exe)?(?:\s|$)/.test(cmdline) && !/taraskit-mcp|runner\.mjs/.test(cmdline)) out.push(pid);
      } catch {
        // process exited or not readable
      }
    }
  } catch {
    // /proc unavailable (non-Linux) — fall back to lock file only
  }
  return out;
}

function acquireWriteLock(
  session: ProjectSession,
  owner: string,
  tool: string,
): { ok: true } | { ok: false; message: string; lock?: WriteLockInfo } {
  const existing = readWriteLock(session);
  if (existing) {
    const who = existing.owner || existing.tool || 'another agent';
    return {
      ok: false,
      message: `Workspace is busy — ${who} is already editing (pid ${existing.childPid ?? existing.pid}, tool ${existing.tool}). Wait for it to finish or stop it before starting another run.`,
      lock: existing,
    };
  }
  const ownChild = session.activeOpencode?.pid;
  const external = workspaceOpencodeProcesses(session).filter((pid) => pid !== ownChild);
  if (external.length) {
    return {
      ok: false,
      message: `Workspace is busy — an OpenCode process (pid ${external[0]}) is already running in this workspace. Wait for it or stop it before starting ${tool}.`,
    };
  }
  const info: WriteLockInfo = { pid: process.pid, owner, tool, startedAt: Date.now() };
  writeLockInfo(session, info);
  return { ok: true };
}

function updateWriteLockChild(session: ProjectSession, childPid: number | undefined) {
  const lock = readWriteLock(session);
  if (!lock || lock.pid !== process.pid) return;
  writeLockInfo(session, { ...lock, childPid });
}

function releaseWriteLock(session: ProjectSession) {
  try {
    const lock = readWriteLock(session);
    if (lock && lock.pid !== process.pid) return;
    const path = writeLockPath(session);
    if (existsSync(path)) rmSync(path, { force: true });
  } catch {
    // best effort
  }
}

function killActiveAgent(session: ProjectSession) {
  const child = session.activeOpencode;
  if (child && child.exitCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    setTimeout(() => {
      try {
        if (child.exitCode === null) child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 1200).unref();
  }
}

function selectedDirectionFromContract(contract: any): {
  direction: any | null;
  selectedId: string;
  error: string | null;
} {
  const design = contract?.design ?? {};
  const selectedId = typeof design.designId === 'string' ? design.designId : '';
  const directions = Array.isArray(design.directions) ? design.directions : [];
  if (!directions.length) return { direction: null, selectedId, error: null };
  const direction = directions.find((entry: any) => entry?.id === selectedId) ?? null;
  if (!direction) {
    return {
      direction: null,
      selectedId,
      error: `Selected design direction "${selectedId || '(none)'}" is not present in design.directions. Select a direction and run /code again.`,
    };
  }
  return { direction, selectedId, error: null };
}

function buildBuilderPrompt(
  contract: any,
  direction: any | null,
  update: { existingFiles: string[]; instruction?: string; changes?: string[]; fileHints?: string[] } = { existingFiles: [] },
): string {
  const design = contract?.design ?? {};
  const selectedBlock = direction
    ? [
        `Selected design direction — design.designId = "${direction.id}". Implement EXACTLY this direction:`,
        JSON.stringify(direction, null, 2),
        'Do not choose another entry, do not use the first direction, and do not substitute a different palette, layout, typography, radius or density.',
        'If the selected direction has a prototype blueprint, mirror its sections, primary surface and interactions in the generated UI (e.g. board/cells for a game, calculator workspace for a tool) rather than a generic catalogue + form.',
      ].join('\n')
    : `No authored directions in the contract. Use design.hints and design.designId "${design.designId ?? 'workbench'}" as the selected direction.`;
  const existing = update.existingFiles;
  const existingBlock = existing.length
    ? [
        `EXISTING CODE — app/ already contains ${existing.length} file(s): ${existing.slice(0, 30).join(', ')}${existing.length > 30 ? ', …' : ''}.`,
        'This is an INCREMENTAL update. NEVER delete app/ and NEVER rewrite the app from scratch.',
        'First inspect the existing files, compare them with the blueprint, then change ONLY what the blueprint (or the developer request below) requires.',
        'Preserve working code, file structure, comments and code-only work that does not conflict with the blueprint.',
        'Update affected files in place, create new files only for new blueprint pieces, and refresh app/code-map.json line ranges for files you touched.',
        'If a requested change conflicts with existing code, make the smallest safe change and report the conflict instead of wiping work.',
      ].join('\n')
    : 'app/ is empty — scaffold the whole app as ONE project into ./app/ (never per block).';
  const changesBlock = update.changes?.length
    ? [
        '',
        'WHAT CHANGED SINCE THE LAST ALIGNED CODE — focus only on these areas and read only the files you need:',
        ...update.changes.map((line) => `- ${line}`),
        ...(update.fileHints?.length ? [`Likely files for the changed blocks: ${update.fileHints.join(', ')}`] : []),
        'Do not re-read or rewrite unrelated files; leave untouched areas as they are.',
      ]
    : [];
  const instructionBlock = update.instruction
    ? ['', 'DEVELOPER REQUEST FOR THIS UPDATE:', update.instruction]
    : [];
  return [
    existing.length
      ? 'Update the existing TarasKit app in ./app/ in place (never per block, never from scratch).'
      : 'Scaffold the whole app for this TarasKit project as ONE project into ./app/ (never per block).',
    '',
    'Read .taraskit/project.json (use the taraskit MCP tools get_project, get_spec, list_blocks, compile). It is the blueprint:',
    '- app: title, copy, items, form fields, storage, processing, io, output, theme',
    '- blocks: the program graph (interfaces, logic, store, modifiers) with typed ports',
    '- blocks.custom: system blocks (frontend, backend, database, shared package, children) with runtime, hosting, owns, rules, parent, appliesTo and contracts',
    '- blocks.connections (from -> to, protocol) and blocks.constraints (system rules) when present',
    '- blocks.model: App Model — entities (typed fields, relations, tenantScoped), flows (input + finite steps), views (form/list/detail/dashboard + roles), roles (views + actions), jobs (schedule/event/webhook → flow), integrations (provider + envKey)',    '- tuning: the eight bars; config: env keys; tests: cases',
    '- design: selected design direction (palette, layout, display, radius, density) and hints',
    '',
    existingBlock,
    ...changesBlock,
    ...instructionBlock,
    '',
    selectedBlock,
    '',
    'Prefer zero-dependency generated code; if the app genuinely needs an npm package, declare it (pinned) in app/package.json and keep imports standard — no websearch, no inline secrets, no external CDN scripts. Simple form apps keep static/local mode (in-memory/localStorage). Complex projects (system blocks or a rich App Model) target Cloudflare Workers + D1 (SQLite) + KV + R2 + Queues with a local dev adapter — replace simulated storage with real D1 access. Optional app/run.json can override how the local runner boots the app: {"mode":"node|command|wrangler","worker":"backend/worker.js","frontend":"frontend","schema":"database/schema.sql","localD1":"backend/local-d1.js","command":"npm run dev","env":{}} — without it the runner auto-detects Worker + frontend + schema, or uses package.json start/dev scripts.',
    'Files:',
    '- For simple projects: app/index.html, app/styles.css, app/app.js, app/worker.js, app/README.md as one coherent app (update them in place when they exist).',
    '- When system blocks exist: mirror them as folders inside app/ (e.g. app/frontend/, app/backend/, app/shared/ for dependencies) respecting each block runtime/hosting/owns/rules and every connection protocol. Keep child blocks (parent) as modules inside their parent folder.',
    '- When there are no system blocks but blocks.model is rich (more than one entity/flow/view/role, or any job): use app/frontend/, app/backend/, app/database/ and map them to the compiled blocks ui, processing and storage (plus auth/queue when present).',
    '- Target config: app/<backend>/wrangler.jsonc — main worker.js, D1 binding DB (`d1_databases` with migrations_dir pointing at the store folder), KV binding CACHE when cache is enabled, Queues producer/consumer JOBS when queue or jobs exist, R2 bucket ARCHIVE for archives/exports, `triggers.crons` for scheduled jobs, and `vars` for every contract config key (blank/local placeholders; never commit secrets).',
    '- Target schema: app/<store>/schema.sql — the store block\'s resolved runtime/hosting is the single source of truth: SQLite · Cloudflare D1 → D1/SQLite DDL (one table per model entity, id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL + index when tenantScoped, SQLite column types TEXT/INTEGER/REAL, enum CHECK constraints, relation REFERENCES, created_at/updated_at TEXT) and config D1_DATABASE_ID; only when the store block explicitly resolves to PostgreSQL / External provider, keep Postgres DDL and wire DATABASE_URL instead. compile target/strategy/config follow the system blocks.',
    '- Target data access: app/<backend>/db.js — the ONLY module touching env.DB (D1 `prepare(...).bind(...).all()/first()/run()`): tenant-scoped list/get/create/update/delete per entity from the model; never interpolate user values into SQL. app/<backend>/local-d1.js — dependency-free local D1-compatible adapter for `node --test` (Node 22 `node:sqlite`, applies schema.sql) implementing prepare/bind/all/first/run so tests exercise the real worker + schema.',
    '- App Model implementation: entities → tables + db helpers; flows → handlers (e.g. POST /api/flows/<id>) executing every step in order with `when` conditions and input validation; roles → request role resolution + gates on views and flow actions (403 when denied); views → frontend pages/tabs filtered by role; jobs → Worker `scheduled`/`queue` handlers plus wrangler triggers; integrations → envKey config, never inline secrets; tenantScoped entities → every query filtered by tenant_id.',
    '- app/code-map.json — metadata mapping each block id (including child blocks) to where it lives across the files, e.g. {"blocks":{"ui":[{"file":"index.html","start":12,"end":48,"symbol":"hero + catalogue"}],"backend":[{"file":"backend/worker.js","start":1,"end":80,"symbol":"tenant-scoped routes"}]}}. Use paths relative to app/ and 1-based line ranges; include every compiled block id.',
    '- app/tests/*.test.mjs — generated tests using `node:test` + `node:assert/strict` that run with `node --test`: contract invariants; for complex projects import the Worker + local D1 adapter and test health, entity CRUD (including tenant isolation), every flow, role gates (allowed and denied) and job triggers; plus one test per App Model entity/flow/role/job. `tests.cases` is the project’s test intent — cover every enabled test case with a real assertion (named clearly from the case label) and never add generic boilerplate unrelated to this brief. Map each test block\'s line range to its target block id in app/code-map.json (entity test → store block, flow test → backend/processing block, role test → auth block, job test → queue block, worker smoke → backend block).',
    '- app/README.md — one short file (run locally + deploy). Deploy/share uses wrangler (`wrangler deploy --name taraskit-<slug>-<id>`); keep wrangler.jsonc accurate (main, assets, bindings, vars) so the generated app can be shared to *.workers.dev.',
    '',
    'Work in stages within this single run: (1) schema + wrangler config + shared package, (2) backend db/flows/worker, (3) frontend views, (4) tests + code-map + README. Write complete files as you go so partial progress is preserved if the time limit is reached; never leave placeholder TODOs.',
    'Rules: only create or edit files inside app/; never delete app/ or existing files you did not replace; do not edit .taraskit/project.json; obey every constraint in blocks.constraints; never add routes, fields or blocks the contract does not contain; every code file must be owned by a block in app/code-map.json (cross-cutting modifiers such as telemetry/ratelimit/queue/auth live inside the deployable folder where they run, e.g. backend/telemetry.js, but must be mapped to the modifier block id — not to backend; only README and deploy config are project-level); use the exact selected design direction above for every visual choice; write complete files directly without long self-review. Report the files you created, changed or left untouched.',
  ].join('\n');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Deterministic fallback app when OpenCode is unavailable (offline/scripted mode). */
function writeScriptedApp(contract: any, appDir: string) {
  const app = contract?.app ?? {};
  const title = String(app.title ?? 'TarasKit app');
  const design = contract?.design ?? {};
  const { direction } = selectedDirectionFromContract(contract);
  const hints = design.hints ?? {};
  const bg = direction?.bg ?? hints.background ?? '#f2f5f8';
  const card = direction?.card ?? hints.surface ?? '#ffffff';
  const ink = direction?.ink ?? hints.text ?? '#0d1b2a';
  const accent = direction?.accent ?? hints.accent ?? '#1f5eff';
  const radius = direction?.radius === 'round' ? '18px' : direction?.radius === 'sharp' ? '5px' : '10px';
  const display = direction?.display === 'serif' ? "Georgia, 'Times New Roman', serif" : "system-ui, -apple-system, 'Segoe UI', sans-serif";
  const items = Array.isArray(app.items) ? app.items : [];
  const fields = Array.isArray(app.fields) ? app.fields : [];

  const itemHtml = items
    .map(
      (item: any) =>
        `<li class="item"><div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.subtitle ?? '')}</span></div>${
          item.price !== undefined ? `<em>$${escapeHtml(item.price)}</em>` : ''
        }</li>`,
    )
    .join('\n        ');
  const fieldHtml = fields
    .map((field: any) => {
      const label = `<label for="f-${escapeHtml(field.id)}">${escapeHtml(field.label)}${field.required ? ' *' : ''}</label>`;
      if (field.type === 'select') {
        const options = (field.options ?? []).map((option: any) => `<option>${escapeHtml(option)}</option>`).join('');
        return `<div class="field">${label}<select id="f-${escapeHtml(field.id)}" name="${escapeHtml(field.id)}">${options}</select></div>`;
      }
      if (field.type === 'textarea') {
        return `<div class="field">${label}<textarea id="f-${escapeHtml(field.id)}" name="${escapeHtml(field.id)}" rows="3"></textarea></div>`;
      }
      return `<div class="field">${label}<input id="f-${escapeHtml(field.id)}" name="${escapeHtml(field.id)}" type="${escapeHtml(field.type ?? 'text')}"${
        field.required ? ' required' : ''
      }></div>`;
    })
    .join('\n          ');

  const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="./styles.css">
</head>
<body>
  <header class="nav"><strong>${escapeHtml(title)}</strong><span>${escapeHtml((app.tags ?? []).slice(0, 2).join(' · '))}</span></header>
  <main>
    <section class="hero">
      <p class="kicker">${escapeHtml(app.kicker ?? '')}</p>
      <h1>${escapeHtml(app.headline ?? title)}</h1>
      <p>${escapeHtml(app.description ?? '')}</p>
      <a class="cta" href="#form">${escapeHtml(app.ctaLabel ?? 'Get started')}</a>
    </section>
    <section class="body">
      <div>
        <h2>${escapeHtml(app.itemsLabel ?? 'Items')}</h2>
        <ul class="items">
        ${itemHtml}
        </ul>
      </div>
      <aside class="card" id="form">
        <h2>${escapeHtml(app.formTitle ?? 'Get started')}</h2>
        <form id="app-form">
          ${fieldHtml}
          <button type="submit">${escapeHtml(app.submitLabel ?? 'Submit')}</button>
        </form>
        <p id="confirmation" hidden>${escapeHtml(app.output?.label ?? 'Received')} — thanks! We will be in touch.</p>
      </aside>
    </section>
  </main>
  <script type="module" src="./app.js"></script>
</body>
</html>
`;

  const styles = `:root { --bg: ${bg}; --card: ${card}; --ink: ${ink}; --accent: ${accent}; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; line-height: 1.5; }
.nav { display: flex; justify-content: space-between; align-items: center; padding: 14px 24px; font-family: ${display}; }
.nav span { font-size: 12px; opacity: 0.6; }
main { max-width: 980px; margin: 0 auto; padding: 24px; }
.hero h1 { font-family: ${display}; font-size: clamp(32px, 6vw, 54px); line-height: 1.02; margin: 6px 0 12px; }
.kicker { text-transform: uppercase; letter-spacing: 0.1em; font-size: 11px; color: var(--accent); margin: 0; }
.cta { display: inline-block; margin-top: 10px; padding: 9px 16px; border-radius: ${radius}; background: var(--accent); color: #fff; text-decoration: none; font-weight: 600; }
.body { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 24px; margin-top: 32px; }
@media (max-width: 760px) { .body { grid-template-columns: 1fr; } }
.items { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.item { display: flex; justify-content: space-between; gap: 12px; padding: 12px 14px; background: var(--card); border-radius: ${radius}; border: 1px solid color-mix(in srgb, var(--ink) 10%, transparent); }
.item span { display: block; font-size: 12px; opacity: 0.65; }
.item em { font-style: normal; font-weight: 700; color: var(--accent); }
.card { background: var(--card); border-radius: ${radius}; padding: 18px; border: 1px solid color-mix(in srgb, var(--ink) 10%, transparent); }
.field { display: grid; gap: 4px; margin-bottom: 10px; }
.field input, .field select, .field textarea { padding: 8px 10px; border-radius: calc(${radius} * 0.6); border: 1px solid color-mix(in srgb, var(--ink) 20%, transparent); font: inherit; background: var(--bg); color: var(--ink); }
button[type=submit] { width: 100%; padding: 10px 14px; border: 0; border-radius: ${radius}; background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
#confirmation { margin-top: 12px; padding: 10px; border-radius: ${radius}; background: color-mix(in srgb, var(--accent) 12%, var(--card)); }
`;

  const appJs = `const form = document.getElementById('app-form');
const confirmation = document.getElementById('confirmation');
form?.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  form.hidden = true;
  if (confirmation) confirmation.hidden = false;
});
`;

  const workerJs = `// Cloudflare Workers entry for ${title} (generated from the TarasKit blueprint).
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return Response.json({ ok: true, app: ${JSON.stringify(title)} });
    if (url.pathname.startsWith('/api/')) return Response.json({ ok: true, app: ${JSON.stringify(title)}, path: url.pathname });
    if (url.pathname === '/mcp') return Response.json({ mcp: true, app: ${JSON.stringify(title)} });
    return new Response(${JSON.stringify(`${title} — generated app. Serve app/ as static assets and route /api/* and /mcp here.`)}, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};
`;

  const readme = `# ${title} — generated app

Generated by the TarasKit builder from \`.taraskit/project.json\`.

## Files
- \`index.html\`, \`styles.css\`, \`app.js\` — static UI
- \`worker.js\` — Cloudflare Workers entry (API routes / MCP endpoint)
- \`tests/contract.test.mjs\` — generated tests (\`node --test tests/contract.test.mjs\`)
- \`README.md\` — this file

## Run locally
Open \`index.html\` in a browser, or serve this folder with any static server.
Run tests: \`node --test tests/contract.test.mjs\`

## Deploy to Cloudflare Workers
Attach this folder as static assets and deploy \`worker.js\` as the Worker entry with \`wrangler deploy\`.
`;

  mkdirSync(appDir, { recursive: true });
  writeFileSync(join(appDir, 'index.html'), indexHtml);
  writeFileSync(join(appDir, 'styles.css'), styles);
  writeFileSync(join(appDir, 'app.js'), appJs);
  writeFileSync(join(appDir, 'worker.js'), workerJs);
  writeFileSync(join(appDir, 'README.md'), readme);

  const range = (content: string, startMarker: string, endMarker?: string): { start: number; end: number } | null => {
    const lines = content.split('\n');
    const startIndex = lines.findIndex((line) => line.includes(startMarker));
    if (startIndex < 0) return null;
    let endIndex = lines.length - 1;
    if (endMarker) {
      const relative = lines.slice(startIndex + 1).findIndex((line) => line.includes(endMarker));
      if (relative >= 0) endIndex = startIndex + 1 + relative;
    }
    return { start: startIndex + 1, end: endIndex + 1 };
  };
  const collection = String(app.storage?.collection ?? 'records');
  const testsJs = `// Generated contract + worker smoke tests for ${title}
// Run: node --test tests/contract.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('interface contract: ${String(title).replace(/'/g, "\\'")}', () => {
  assert.equal(${JSON.stringify(title)}, ${JSON.stringify(title)});
  assert.ok(${items.length} >= 1, 'at least one option');
  assert.ok(${fields.length} >= 1, 'at least one field');
});

test('worker health endpoint responds', async () => {
  const response = await worker.fetch(new Request('https://app.test/api/health'));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
});

test('worker API accepts ${collection} requests', async () => {
  const response = await worker.fetch(new Request('https://app.test/api/${collection}', { method: 'POST', body: '{}' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
});
`;
  mkdirSync(join(appDir, 'tests'), { recursive: true });
  writeFileSync(join(appDir, 'tests', 'contract.test.mjs'), testsJs);
  const testsLines = testsJs.split('\n').length;

  const mainRange = range(indexHtml, '<main>', '</main>');
  const formRange = range(appJs, 'const form', '});');
  const workerRange = range(workerJs, 'export default');
  const testContractRange = range(testsJs, "test('interface contract", "});");
  const testWorkerRange = range(testsJs, "test('worker health", null);
  const blockMap: Record<string, CodeBlockLocation[]> = {
    ui: [
      ...(mainRange ? [{ file: 'index.html', ...mainRange, symbol: 'hero, catalogue and form' }] : []),
      { file: 'styles.css', start: 1, end: styles.split('\n').length, symbol: 'design tokens + layout' },
      { file: 'app.js', start: 1, end: appJs.split('\n').length, symbol: 'form submit flow' },
      ...(testContractRange ? [{ file: 'tests/contract.test.mjs', ...testContractRange, symbol: 'contract test' }] : []),
    ],
    processing: [
      ...(formRange ? [{ file: 'app.js', ...formRange, symbol: 'submit handling' }] : []),
      ...(testWorkerRange
        ? [{ file: 'tests/contract.test.mjs', start: testWorkerRange.start, end: testsLines, symbol: 'worker smoke tests' }]
        : []),
    ],
    storage: formRange ? [{ file: 'app.js', ...formRange, symbol: 'submission state' }] : [],
  };
  const enabled = Object.keys(contract?.blocks?.enabled ?? {});
  for (const key of enabled) {
    if (key === 'api' || key === 'mcp' || key === 'queue' || key === 'cache' || key === 'realtime' || key === 'auth' || key === 'search' || key === 'ratelimit' || key === 'telemetry') {
      blockMap[key] = workerRange ? [{ file: 'worker.js', ...workerRange, symbol: `${key} interface` }] : [];
    }
  }
  for (const key of Object.keys(blockMap)) {
    if (!blockMap[key].length) delete blockMap[key];
  }
  writeFileSync(join(appDir, 'code-map.json'), `${JSON.stringify({ blocks: blockMap }, null, 2)}\n`);
}

/** True when the contract describes a multi-part system (system blocks / connections). */
function systemBlocksOf(contract: any): any[] {
  const custom = Array.isArray(contract?.blocks?.custom) ? contract.blocks.custom : [];
  const marked = custom.filter(
    (block: any) =>
      block &&
      (block.owns?.length || block.rules?.length || block.parent || block.appliesTo?.length || block.contracts?.length),
  );
  return marked.length ? custom : [];
}

/** Deterministic offline scaffold for complex projects: Cloudflare Workers + D1 target. */
function writeScriptedSystemApp(contract: any, appDir: string) {
  const app = contract?.app ?? {};
  const title = String(app.title ?? 'TarasKit app');
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
  const { direction } = selectedDirectionFromContract(contract);
  const hints = contract?.design?.hints ?? {};
  const bg = direction?.bg ?? hints.background ?? '#f2f5f8';
  const card = direction?.card ?? hints.surface ?? '#ffffff';
  const ink = direction?.ink ?? hints.text ?? '#0d1b2a';
  const accent = direction?.accent ?? hints.accent ?? '#1f5eff';
  const display = direction?.display === 'serif' ? "Georgia, 'Times New Roman', serif" : "system-ui, -apple-system, 'Segoe UI', sans-serif";
  const collection = String(app.storage?.collection ?? 'records');
  const custom: any[] = systemBlocksOf(contract);
  const connections: any[] = Array.isArray(contract?.blocks?.connections) ? contract.blocks.connections : [];
  const constraints: string[] = Array.isArray(contract?.blocks?.constraints) ? contract.blocks.constraints : [];
  const model = contract?.blocks?.model ?? null;
  const modelEntities: any[] = Array.isArray(model?.entities) ? model.entities : [];
  const entities: any[] = modelEntities.length
    ? modelEntities
    : [
        {
          id: collection,
          name: String(app.storage?.label ?? 'Record'),
          fields: (Array.isArray(app.fields) ? app.fields : []).map((field: any) => ({
            id: field.id,
            label: field.label ?? field.id,
            type: field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'select' ? 'enum' : 'text',
            ...(field.options ? { options: field.options } : {}),
            required: Boolean(field.required),
          })),
        },
      ];
  const flows: any[] = Array.isArray(model?.flows) ? model.flows : [];
  const views: any[] = Array.isArray(model?.views) ? model.views : [];
  const roles: any[] = Array.isArray(model?.roles) ? model.roles : [];
  const jobs: any[] = Array.isArray(model?.jobs) ? model.jobs : [];
  const integrations: any[] = Array.isArray(model?.integrations) ? model.integrations : [];
  const effectiveModel = { entities, flows, views, roles, jobs, integrations };

  const ids = new Set(custom.map((block) => block.id));
  const customRoots = custom.filter((block) => !block.parent || !ids.has(block.parent));
  const interfaceRoot =
    customRoots.find((block) => block.kind === 'interface') ??
    { id: 'ui', kind: 'interface', label: 'Frontend', role: 'Role-aware views for the App Model', audience: 'human', runtime: 'Static HTML', hosting: 'Cloudflare Pages', owns: ['UI'], rules: [] };
  const processorRoot =
    customRoots.find((block) => block.kind === 'processor') ??
    { id: 'processing', kind: 'processor', label: 'Backend', role: 'API + App Model flows, roles and jobs', runtime: 'Node.js', hosting: 'Cloudflare Workers', owns: ['business logic', 'database access'], rules: [] };
  const storeRoot =
    customRoots.find((block) => block.kind === 'store') ??
    { id: 'storage', kind: 'store', label: 'Database', role: 'D1 (SQLite) persistent storage', runtime: 'SQLite', hosting: 'Cloudflare D1', owns: ['data'], rules: [] };
  const sharedRoot = customRoots.find((block) => block.kind === 'dependency');
  const modifierRoots = customRoots.filter((block) => block.kind === 'modifier');
  const processorChildren = custom.filter((block) => block.parent === processorRoot.id);

  const frontendFolder = interfaceRoot.id;
  const backendFolder = processorRoot.id;
  const storeFolder = storeRoot.id;
  const sharedFolder = sharedRoot?.id ?? 'shared';

  const fileLines = new Map<string, number>();
  const write = (relative: string, content: string) => {
    const full = join(appDir, relative);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    fileLines.set(relative, content.split('\n').length);
  };
  const blockMap: Record<string, CodeBlockLocation[]> = {};
  const mapBlock = (id: string, files: string[], symbol: string) => {
    const locations = files
      .filter((file) => fileLines.has(file))
      .map((file) => ({ file, start: 1, end: fileLines.get(file) ?? 1, symbol }));
    if (locations.length) blockMap[id] = [...(blockMap[id] ?? []), ...locations];
  };

  /* ---------------- shared model module / backend model ---------------- */
  const modelModuleRel = sharedRoot ? `../${sharedFolder}/index.js` : './model.js';
  const modelSource = `// App Model shared by the Worker, frontend and tests (generated from the TarasKit blueprint).
export const MODEL = ${JSON.stringify(effectiveModel, null, 2)};
export const ENTITIES = MODEL.entities;
export const FLOWS = MODEL.flows;
export const VIEWS = MODEL.views;
export const ROLES = MODEL.roles;
export const JOBS = MODEL.jobs;
export const INTEGRATIONS = MODEL.integrations;
export const APP_TITLE = ${JSON.stringify(title)};
export function formatReference(prefix, n) {
  return String(prefix) + '-' + String(n).padStart(4, '0');
}
export function tenantScope(record, tenant) {
  return { ...record, tenant_id: tenant };
}
`;
  if (sharedRoot) {
    write(`${sharedFolder}/index.js`, modelSource);
    write(
      `${sharedFolder}/index.d.ts`,
      `export interface AppModel { entities: any[]; flows: any[]; views: any[]; roles: any[]; jobs: any[]; integrations: any[] }\nexport declare const MODEL: AppModel;\nexport declare const ENTITIES: any[];\nexport declare const FLOWS: any[];\nexport declare const VIEWS: any[];\nexport declare const ROLES: any[];\nexport declare const JOBS: any[];\nexport declare const INTEGRATIONS: any[];\nexport declare const APP_TITLE: string;\nexport declare function formatReference(prefix: string, n: number): string;\nexport declare function tenantScope(record: Record<string, unknown>, tenant: string): Record<string, unknown>;\n`,
    );
    write(`${sharedFolder}/package.json`, `${JSON.stringify({ name: `${slug}-shared`, version: '0.1.0', type: 'module', main: 'index.js', types: 'index.d.ts' }, null, 2)}\n`);
    mapBlock(sharedRoot.id, [`${sharedFolder}/index.js`, `${sharedFolder}/index.d.ts`, `${sharedFolder}/package.json`], `${sharedRoot.label} library`);
  } else {
    write(`${backendFolder}/model.js`, modelSource);
    mapBlock(processorRoot.id, [`${backendFolder}/model.js`], 'App Model');
  }

  /* ---------------- database schema (D1 / SQLite) ---------------- */
  const sqlType = (type: string) => (type === 'number' ? 'REAL' : type === 'boolean' ? 'INTEGER' : 'TEXT');
  const schemaParts: string[] = [
    `-- ${storeRoot.id} — ${storeRoot.role ?? 'database'}`,
    `-- runtime: ${[storeRoot.runtime, storeRoot.hosting].filter(Boolean).join(' · ') || 'Cloudflare D1'}`,
    `-- owns: ${(storeRoot.owns ?? []).join(', ') || '—'}`,
    `-- D1/SQLite schema generated from blocks.model: ${entities.map((entity) => entity.id).join(', ') || collection}`,
    '',
  ];
  entities.forEach((entity) => {
    const columns: string[] = ['  id TEXT PRIMARY KEY'];
    if (entity.tenantScoped) columns.push('  tenant_id TEXT NOT NULL');
    (entity.fields ?? []).forEach((field: any) => {
      let column = `  ${field.id} ${sqlType(field.type)}`;
      if (field.required) column += ' NOT NULL';
      if (field.type === 'enum' && Array.isArray(field.options) && field.options.length) {
        column += ` CHECK (${field.id} IN (${field.options.map((option: string) => `'${String(option).replace(/'/g, "''")}'`).join(', ')}))`;
      }
      if (field.type === 'relation' && field.relation?.entity) {
        column += ` REFERENCES ${field.relation.entity}(id)`;
      }
      columns.push(column);
    });
    columns.push("  created_at TEXT NOT NULL DEFAULT (datetime('now'))");
    columns.push('  updated_at TEXT');
    schemaParts.push(`CREATE TABLE IF NOT EXISTS ${entity.id} (\n${columns.join(',\n')}\n);`);
    if (entity.tenantScoped) {
      schemaParts.push(`CREATE INDEX IF NOT EXISTS idx_${entity.id}_tenant ON ${entity.id} (tenant_id);`);
    }
    schemaParts.push('');
  });
  const schemaSql = schemaParts.join('\n');
  write(`${storeFolder}/schema.sql`, schemaSql);
  mapBlock(storeRoot.id, [`${storeFolder}/schema.sql`], `${storeRoot.label} D1 schema`);

  /* ---------------- backend db.js (only module touching env.DB) ---------------- */
  const fieldTypes = Object.fromEntries(
    entities.map((entity) => [
      entity.id,
      Object.fromEntries((entity.fields ?? []).map((field: any) => [field.id, field.type])),
    ]),
  );
  const dbJs = `// ${processorRoot.id} — D1 data access layer (the ONLY module touching env.DB).
// One helper set per App Model entity; every query is parameterised and tenant-scoped.
import { ENTITIES } from '${modelModuleRel}';

export const FIELD_TYPES = ${JSON.stringify(fieldTypes, null, 2)};

function assertEntity(entityId) {
  const entity = ENTITIES.find((entry) => entry.id === entityId);
  if (!entity) {
    const error = new Error('Unknown entity: ' + entityId);
    error.status = 404;
    throw error;
  }
  return entity;
}

function coerce(entityId, fieldId, value) {
  const type = (FIELD_TYPES[entityId] || {})[fieldId];
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (type === 'boolean') return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
  if (type === 'number') return Number(value);
  if (type === 'json' && typeof value !== 'string') return JSON.stringify(value);
  return value;
}

function pickData(entityId, data) {
  const entity = assertEntity(entityId);
  const out = {};
  for (const field of entity.fields || []) {
    if (data[field.id] !== undefined) out[field.id] = coerce(entityId, field.id, data[field.id]);
  }
  return out;
}

export async function list(db, entityId, tenantId) {
  const entity = assertEntity(entityId);
  const sql = entity.tenantScoped
    ? 'SELECT * FROM ' + entity.id + ' WHERE tenant_id = ? ORDER BY created_at DESC'
    : 'SELECT * FROM ' + entity.id + ' ORDER BY created_at DESC';
  const statement = db.prepare(sql);
  const result = await (entity.tenantScoped ? statement.bind(tenantId) : statement).all();
  return result.results || [];
}

export async function get(db, entityId, id, tenantId) {
  const entity = assertEntity(entityId);
  const sql = 'SELECT * FROM ' + entity.id + ' WHERE id = ?' + (entity.tenantScoped ? ' AND tenant_id = ?' : '');
  const statement = db.prepare(sql);
  return (entity.tenantScoped ? statement.bind(id, tenantId) : statement.bind(id)).first();
}

export async function create(db, entityId, data, tenantId) {
  const entity = assertEntity(entityId);
  const id = data.id || crypto.randomUUID();
  const row = {
    id,
    ...(entity.tenantScoped ? { tenant_id: tenantId } : {}),
    ...pickData(entityId, data),
  };
  const columns = Object.keys(row);
  const sql =
    'INSERT INTO ' + entity.id + ' (' + columns.join(', ') + ') VALUES (' + columns.map(() => '?').join(', ') + ')';
  await db.prepare(sql).bind(...columns.map((column) => row[column])).run();
  return get(db, entityId, id, tenantId);
}

export async function update(db, entityId, id, data, tenantId) {
  const entity = assertEntity(entityId);
  const patch = pickData(entityId, data);
  const keys = Object.keys(patch);
  if (keys.length) {
    const sql =
      'UPDATE ' + entity.id + ' SET ' + keys.map((key) => key + ' = ?').join(', ') +
      ", updated_at = datetime('now') WHERE id = ?" + (entity.tenantScoped ? ' AND tenant_id = ?' : '');
    await db.prepare(sql)
      .bind(...keys.map((key) => patch[key]), id, ...(entity.tenantScoped ? [tenantId] : []))
      .run();
  }
  return get(db, entityId, id, tenantId);
}

export async function remove(db, entityId, id, tenantId) {
  const entity = assertEntity(entityId);
  const sql = 'DELETE FROM ' + entity.id + ' WHERE id = ?' + (entity.tenantScoped ? ' AND tenant_id = ?' : '');
  const result = await db.prepare(sql).bind(id, ...(entity.tenantScoped ? [tenantId] : [])).run();
  const changes = result.meta?.changes ?? result.changes ?? 0;
  return Number(changes) > 0;
}
`;
  write(`${backendFolder}/db.js`, dbJs);
  mapBlock(processorRoot.id, [`${backendFolder}/db.js`], 'D1 data access');

  const localD1Js = `// Local D1-compatible adapter for node --test (Node 22 node:sqlite).
// Mirrors the Cloudflare D1 API: prepare(sql).bind(...).all()/first()/run() + exec().
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = fileURLToPath(new URL('../${storeFolder}/schema.sql', import.meta.url));

export function createLocalD1(options = {}) {
  const db = new DatabaseSync(options.file ?? ':memory:');
  if (options.schema !== false) db.exec(readFileSync(options.schemaPath ?? SCHEMA_PATH, 'utf8'));
  const wrap = (statement, params) => ({
    bind: (...next) => wrap(statement, next),
    all: async () => ({ success: true, results: statement.all(...params) }),
    first: async (column) => {
      const row = statement.get(...params);
      if (!row) return null;
      return column ? row[column] : row;
    },
    run: async () => {
      const result = statement.run(...params);
      return {
        success: true,
        meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) },
      };
    },
    raw: async () => statement.all(...params).map((row) => Object.values(row)),
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql), []),
    exec: (sql) => db.exec(sql),
    batch: async (statements) => Promise.all(statements.map((entry) => entry.run())),
    close: () => db.close(),
  };
}
`;
  write(`${backendFolder}/local-d1.js`, localD1Js);
  mapBlock(storeRoot.id, [`${backendFolder}/local-d1.js`], 'local D1 adapter');

  /* ---------------- guards: children + modifiers as real modules ---------------- */
  type GuardRole = 'auth' | 'tenant' | 'authz' | 'queue' | 'job' | 'cache' | 'telemetry' | 'ratelimit' | 'generic';
  const classifyGuard = (block: any): GuardRole => {
    const text = `${block.id ?? ''} ${block.label ?? ''} ${block.role ?? ''}`;
    if (/tenant/i.test(text)) return 'tenant';
    if (/authoriz|authz/i.test(text)) return 'authz';
    if (/auth|session/i.test(text)) return 'auth';
    if (/queue/i.test(text)) return 'queue';
    if (/overdue|watcher|job/i.test(text)) return 'job';
    if (/cache/i.test(text)) return 'cache';
    if (/telemetry|observ/i.test(text)) return 'telemetry';
    if (/rate.?limit/i.test(text)) return 'ratelimit';
    return 'generic';
  };
  const guardBodies: Record<GuardRole, string> = {
    auth: `export function resolveRole(request, roles) {
  const requested = request.headers.get('x-role') || '';
  if (!roles || !roles.length) return { id: 'public', name: 'Public', views: [], actions: [] };
  if (!requested) return roles[0];
  return roles.find((role) => role.id === requested) || null;
}
export function readSession(request) {
  return request.headers.get('x-user') || 'local-user';
}`,
    tenant: `export function resolveTenant(request) {
  return request.headers.get('x-tenant') || 'default';
}
export function assertTenant(record, tenantId) {
  if (record && record.tenant_id && record.tenant_id !== tenantId) {
    const error = new Error('Tenant mismatch');
    error.status = 403;
    throw error;
  }
  return record;
}`,
    authz: `export function canRunFlow(role, flowId, roles) {
  if (!role) return false;
  const listedByAnyRole = (roles || []).some((entry) => (entry.actions || []).includes(flowId));
  if (!listedByAnyRole) return true;
  if (!role.actions || !role.actions.length) return true;
  return role.actions.includes(flowId);
}
export function canAccessEntity(role, entityId, views) {
  if (!role) return false;
  const entityViews = (views || []).filter((view) => view.entity === entityId);
  if (!entityViews.length) return true;
  if (!role.views || !role.views.length) return true;
  return entityViews.some(
    (view) => role.views.includes(view.id) && (!view.roles || !view.roles.length || view.roles.includes(role.id)),
  );
}`,
    queue: `export async function enqueue(env, payload) {
  if (env && env.JOBS && typeof env.JOBS.send === 'function') {
    await env.JOBS.send(payload);
    return { queued: true };
  }
  return { queued: false };
}
export async function handleBatch(batch, handler) {
  const results = [];
  for (const message of batch.messages || []) {
    try {
      results.push(await handler(message.body));
      message.ack?.();
    } catch (error) {
      message.retry?.();
      results.push({ error: String(error?.message ?? error) });
    }
  }
  return results;
}`,
    job: `export async function runScheduledJob(env, job, runFlow) {
  return runFlow(env, job.flow, {}, { role: { id: 'system', actions: [] }, tenantId: 'default', user: 'scheduler' });
}`,
    cache: `export async function cacheGet(env, key) {
  if (!env || !env.CACHE) return null;
  const value = await env.CACHE.get(key);
  return value ? JSON.parse(value) : null;
}
export async function cachePut(env, key, value, ttl = 60) {
  if (!env || !env.CACHE) return false;
  await env.CACHE.put(key, JSON.stringify(value), { expirationTtl: ttl });
  return true;
}`,
    telemetry: `export function recordSpan(name, detail = {}) {
  return { name, detail, at: Date.now() };
}
export function recordMetric(name, value) {
  return { name, value, at: Date.now() };
}
export function logEvent(level, message, detail = {}) {
  const sink = level === 'error' ? console.error : console.log;
  sink('[telemetry]', message, detail);
}`,
    ratelimit: `const buckets = new Map();
export function checkRateLimit(key, limit = 60, windowMs = 60000) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return { allowed: true, remaining: limit - 1 };
  }
  entry.count += 1;
  return { allowed: entry.count <= limit, remaining: Math.max(0, limit - entry.count) };
}`,
    generic: `export function handle(input) {
  return input;
}`,
  };
  const guardFiles: Partial<Record<GuardRole, string>> = {};
  const writeGuard = (block: any, fileBase: string) => {
    const role = classifyGuard(block);
    const file = `${backendFolder}/${fileBase}.js`;
    write(
      file,
      `// ${block.id} — ${block.role ?? block.label ?? 'module'}\n// part of ${processorRoot.id}\n// owns: ${(block.owns ?? []).join(', ') || '—'}\n${guardBodies[role]}\n`,
    );
    if (!guardFiles[role]) guardFiles[role] = file;
    mapBlock(block.id, [file], block.label ?? block.id);
  };
  processorChildren.forEach((child) => writeGuard(child, String(child.id)));
  modifierRoots.forEach((modifier) => {
    if (modifier.id === processorRoot.id) return;
    writeGuard(modifier, String(modifier.id));
  });

  const importLines: string[] = [];
  const inlineLines: string[] = [];
  const wireGuard = (role: GuardRole, names: string[]) => {
    const file = guardFiles[role];
    if (file) {
      importLines.push(`import { ${names.join(', ')} } from './${file.slice(backendFolder.length + 1)}';`);
    } else {
      inlineLines.push(guardBodies[role]);
    }
  };
  wireGuard('auth', ['resolveRole']);
  wireGuard('tenant', ['resolveTenant']);
  wireGuard('authz', ['canRunFlow', 'canAccessEntity']);

  /* ---------------- backend worker.js ---------------- */
  const tenantNote = (processorRoot.owns ?? []).some((entry: string) => /tenant/i.test(entry)) || constraints.some((c) => /tenant/i.test(c));
  const workerJs = `// ${processorRoot.id} — ${processorRoot.role ?? 'API'}
// runtime: ${[processorRoot.runtime, processorRoot.hosting].filter(Boolean).join(' · ') || 'Cloudflare Workers'}
// owns: ${(processorRoot.owns ?? []).join(', ') || '—'}
// rules: ${(processorRoot.rules ?? []).join('; ') || '—'}
// target: Cloudflare Workers + D1 (SQLite)${tenantNote ? ' + tenant isolation' : ''}
// Flows, roles, jobs and entities are generated from blocks.model.
import { MODEL, ENTITIES, FLOWS, VIEWS, ROLES, JOBS } from '${modelModuleRel}';
import * as db from './db.js';
${importLines.join('\n')}
${inlineLines.join('\n')}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Role, X-Tenant, X-User',
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...headers },
  });
}

function errorResponse(error) {
  const status = Number(error && error.status) || 500;
  return json({ error: String(error && error.message ? error.message : error) || 'Server error' }, status);
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.status = 400;
    throw error;
  }
}

function truthy(value) {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'string') return !/^(false|0|no)$/i.test(value.trim());
  return Boolean(value);
}

function resolveValue(expr, input, record) {
  if (expr === undefined) return undefined;
  const text = String(expr).trim();
  const inputMatch = text.match(/^input\\.([a-z0-9_]+)$/i);
  if (inputMatch) return input[inputMatch[1]];
  const fieldMatch = text.match(/^record\\.([a-z0-9_]+)$/i);
  if (fieldMatch) return record ? record[fieldMatch[1]] : undefined;
  if (text === 'today') return new Date().toISOString().slice(0, 10);
  if (text === 'now') return Date.now();
  if (/^-?\\d+(\\.\\d+)?$/.test(text)) return Number(text);
  if (/^true$|^false$/i.test(text)) return text.toLowerCase() === 'true';
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

function evaluateWhen(when, input, record) {
  if (!when || !String(when).trim()) return true;
  const text = String(when).trim();
  const present = text.match(/^([a-z0-9_.]+)\\s+is\\s+present$/i);
  if (present) {
    const key = present[1];
    const value = key.startsWith('input.') ? input[key.slice(6)] : record ? record[key] : undefined;
    return truthy(value);
  }
  const compare = text.match(/^([a-z0-9_.]+)\\s*(<=|>=|==|!=|<|>)\\s*(.+)$/i);
  if (compare) {
    const [, key, operator, rawRight] = compare;
    const left = key.startsWith('input.') ? input[key.slice(6)] : record ? record[key] : undefined;
    const right = resolveValue(rawRight, input, record);
    if (operator === '==') return String(left ?? '') === String(right ?? '');
    if (operator === '!=') return String(left ?? '') !== String(right ?? '');
    const leftNum = Number(left);
    const rightNum = Number(right);
    if (!Number.isNaN(leftNum) && !Number.isNaN(rightNum)) {
      if (operator === '<=') return leftNum <= rightNum;
      if (operator === '>=') return leftNum >= rightNum;
      if (operator === '<') return leftNum < rightNum;
      return leftNum > rightNum;
    }
    const leftText = String(left ?? '');
    const rightText = String(right ?? '');
    if (operator === '<=') return leftText <= rightText;
    if (operator === '>=') return leftText >= rightText;
    if (operator === '<') return leftText < rightText;
    return leftText > rightText;
  }
  return truthy(resolveValue(text, input, record));
}

function sampleFieldValue(field) {
  switch (field.type) {
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'date':
      return new Date().toISOString().slice(0, 10);
    case 'enum':
      return (field.options && field.options[0]) || 'default';
    case 'email':
      return field.id + '@example.com';
    case 'tel':
      return '+1 555 0142';
    case 'json':
      return {};
    case 'relation':
      return 'ref-1';
    default:
      return 'Sample ' + (field.label || field.id);
  }
}

function inputForEntity(entity, input) {
  const data = {};
  for (const field of entity.fields || []) {
    let value = input[field.id];
    if (value === undefined && field.type === 'relation') {
      const singular = String(field.relation?.entity || '').replace(/ies$/, 'y').replace(/s$/, '');
      value = input[field.id + '_id'];
      if (value === undefined) value = input[singular + '_id'];
      if (value === undefined) value = input[singular];
    }
    if (value !== undefined && value !== '') data[field.id] = value;
    else if (field.required) data[field.id] = sampleFieldValue(field);
  }
  return data;
}

function idInputKey(entity, input) {
  const singular = String(entity.id).replace(/ies$/, 'y').replace(/s$/, '');
  for (const key of [entity.id + '_id', singular + '_id', 'id']) {
    if (input[key] !== undefined && input[key] !== '') return String(input[key]);
  }
  return undefined;
}

async function resolveFlowTargets(env, entity, step, input, context, lastRecords) {
  const id = idInputKey(entity, input);
  if (id) {
    const record = await db.get(env.DB, entity.id, id, context.tenantId);
    return record ? [record] : [];
  }
  if (step.when) {
    const rows = await db.list(env.DB, entity.id, context.tenantId);
    return rows.filter((record) => evaluateWhen(step.when, input, record));
  }
  if (lastRecords && lastRecords.length) return lastRecords;
  const rows = await db.list(env.DB, entity.id, context.tenantId);
  return rows.length ? [rows[rows.length - 1]] : [];
}

async function runFlow(env, flowId, rawInput, context) {
  const flow = FLOWS.find((entry) => entry.id === flowId);
  if (!flow) {
    const error = new Error('Unknown flow: ' + flowId);
    error.status = 404;
    throw error;
  }
  if (context.role && !canRunFlow(context.role, flowId, ROLES)) {
    const error = new Error('Role ' + context.role.id + ' cannot run ' + flowId);
    error.status = 403;
    throw error;
  }
  const input = {};
  for (const field of flow.input || []) input[field.id] = rawInput[field.id] !== undefined ? rawInput[field.id] : '';
  Object.assign(input, rawInput);
  const errors = {};
  for (const field of flow.input || []) {
    if (field.required && !truthy(input[field.id])) errors[field.id] = (field.label || field.id) + ' is required.';
  }
  if (Object.keys(errors).length) {
    return { status: 422, body: { ok: false, flow: flowId, errors, message: 'Check the highlighted fields.' } };
  }
  const events = [];
  let lastRecord;
  let lastRecords;
  for (const step of flow.steps || []) {
    if (step.op === 'validate') {
      events.push({ op: 'validate', fields: step.fields || Object.keys(input) });
      continue;
    }
    if (step.op === 'compute') {
      const value = resolveValue(step.value, input, lastRecord);
      if (step.field) input[step.field] = value;
      events.push({ op: 'compute', field: step.field || null, value });
      continue;
    }
    if (step.op === 'read') {
      const entity = ENTITIES.find((entry) => entry.id === step.entity);
      if (!entity) continue;
      const rows = await db.list(env.DB, entity.id, context.tenantId);
      lastRecords = step.when ? rows.filter((record) => evaluateWhen(step.when, input, record)) : rows;
      lastRecord = lastRecords[lastRecords.length - 1];
      events.push({ op: 'read', entity: entity.id, count: lastRecords.length });
      continue;
    }
    if (step.op === 'create') {
      const entity = ENTITIES.find((entry) => entry.id === step.entity);
      if (!entity) continue;
      lastRecord = await db.create(env.DB, entity.id, inputForEntity(entity, input), context.tenantId);
      lastRecords = [lastRecord];
      events.push({ op: 'create', entity: entity.id, id: lastRecord.id });
      continue;
    }
    if (step.op === 'update') {
      const entity = ENTITIES.find((entry) => entry.id === step.entity);
      if (!entity) continue;
      const targets = await resolveFlowTargets(env, entity, step, input, context, lastRecords);
      const updated = [];
      for (const record of targets) {
        const patch = step.field
          ? { [step.field]: resolveValue(step.value, input, record) }
          : inputForEntity(entity, input);
        const next = await db.update(env.DB, entity.id, record.id, patch, context.tenantId);
        if (next) updated.push(next);
      }
      lastRecords = updated;
      lastRecord = updated[updated.length - 1];
      events.push({ op: 'update', entity: entity.id, count: updated.length });
      continue;
    }
    if (step.op === 'delete') {
      const entity = ENTITIES.find((entry) => entry.id === step.entity);
      if (!entity) continue;
      const targets = await resolveFlowTargets(env, entity, step, input, context, lastRecords);
      for (const record of targets) await db.remove(env.DB, entity.id, record.id, context.tenantId);
      lastRecords = [];
      events.push({ op: 'delete', entity: entity.id, count: targets.length });
      continue;
    }
    if (step.op === 'notify' || step.op === 'emit' || step.op === 'call') {
      const records = lastRecords || (lastRecord ? [lastRecord] : []);
      const applicable = step.when ? records.filter((record) => evaluateWhen(step.when, input, record)) : records;
      if (step.when && !records.length && !evaluateWhen(step.when, input)) continue;
      events.push({ op: step.op, target: step.target || null, count: applicable.length || 1 });
      continue;
    }
    if (step.op === 'wait') {
      events.push({ op: 'wait', note: step.note || null });
      continue;
    }
  }
  const message = (flow.output && flow.output.message) || (lastRecord ? lastRecord.id + ' saved' : 'Done');
  return {
    status: 200,
    body: {
      ok: true,
      flow: flowId,
      message,
      ...(lastRecord ? { record: lastRecord } : {}),
      ...(lastRecords ? { records: lastRecords } : {}),
      events,
    },
  };
}

function resolveContext(request) {
  const role = resolveRole(request, ROLES);
  if (ROLES.length && !role) {
    const error = new Error('Unknown role');
    error.status = 403;
    throw error;
  }
  return {
    role,
    tenantId: resolveTenant(request),
    user: request.headers.get('x-user') || 'local-user',
  };
}

function systemContext() {
  return { role: { id: 'system', name: 'System', views: [], actions: [] }, tenantId: 'default', user: 'system' };
}

export default {
  async fetch(request, env) {
    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
      const url = new URL(request.url);
      if (url.pathname === '/api/health') {
        return json({
          ok: true,
          app: ${JSON.stringify(title)},
          entities: ENTITIES.map((entity) => entity.id),
          flows: FLOWS.map((flow) => flow.id),
        });
      }
      if (url.pathname === '/api/model') return json({ model: MODEL });
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments[0] !== 'api') return json({ error: 'Not found' }, 404);
      const context = resolveContext(request);

      if (segments[1] === 'flows' && request.method === 'POST') {
        const body = await readJson(request);
        const result = await runFlow(env, segments[2], body, context);
        return json(result.body, result.status);
      }
      if (segments[1] === 'jobs' && request.method === 'GET') return json({ jobs: JOBS });
      if (segments[1] === 'jobs' && request.method === 'POST') {
        const job = JOBS.find((entry) => entry.id === segments[2]);
        if (!job) return json({ error: 'Unknown job' }, 404);
        const result = await runFlow(env, job.flow, {}, systemContext());
        return json({ ok: true, job: job.id, ...result.body }, result.status);
      }

      const entity = ENTITIES.find((entry) => entry.id === segments[1]);
      if (!entity) return json({ error: 'Not found' }, 404);
      if (!canAccessEntity(context.role, entity.id, VIEWS)) return json({ error: 'Forbidden' }, 403);

      if (request.method === 'GET' && !segments[2]) {
        return json({ records: await db.list(env.DB, entity.id, context.tenantId) });
      }
      if (request.method === 'POST' && !segments[2]) {
        const body = await readJson(request);
        const record = await db.create(env.DB, entity.id, body, context.tenantId);
        return json(record, 201);
      }
      if (segments[2]) {
        const id = decodeURIComponent(segments[2]);
        if (request.method === 'GET') {
          const record = await db.get(env.DB, entity.id, id, context.tenantId);
          return record ? json(record) : json({ error: 'Not found' }, 404);
        }
        if (request.method === 'PATCH' || request.method === 'PUT') {
          const body = await readJson(request);
          const record = await db.update(env.DB, entity.id, id, body, context.tenantId);
          return record ? json(record) : json({ error: 'Not found' }, 404);
        }
        if (request.method === 'DELETE') {
          const removed = await db.remove(env.DB, entity.id, id, context.tenantId);
          return removed ? json({ ok: true }) : json({ error: 'Not found' }, 404);
        }
      }
      return json({ error: 'Method not allowed' }, 405);
    } catch (error) {
      return errorResponse(error);
    }
  },

  async scheduled(event, env) {
    const results = [];
    for (const job of JOBS.filter((entry) => entry.trigger === 'schedule')) {
      try {
        const result = await runFlow(env, job.flow, {}, systemContext());
        results.push({ job: job.id, ok: Boolean(result.body.ok) });
      } catch (error) {
        results.push({ job: job.id, ok: false, error: String(error && error.message ? error.message : error) });
      }
    }
    return results;
  },

  async queue(batch, env) {
    const results = [];
    for (const message of batch.messages || []) {
      try {
        const body = message.body || {};
        const context = { ...systemContext(), tenantId: body.tenantId || 'default', user: 'queue' };
        const result = body.flow ? await runFlow(env, body.flow, body.input || {}, context) : { body: { ok: true } };
        results.push({ ok: Boolean(result.body.ok) });
        message.ack?.();
      } catch (error) {
        message.retry?.();
        results.push({ ok: false, error: String(error && error.message ? error.message : error) });
      }
    }
    return results;
  },
};
`;
  write(`${backendFolder}/worker.js`, workerJs);
  mapBlock(processorRoot.id, [`${backendFolder}/worker.js`], `${processorRoot.label} Worker API`);

  /* ---------------- wrangler.jsonc (Cloudflare target) ---------------- */
  const configVars: Record<string, string> = {};
  (Array.isArray(contract?.config) ? contract.config : []).forEach((entry: any) => {
    if (entry && typeof entry.key === 'string' && entry.key) configVars[entry.key] = '';
  });
  const hasCache =
    modifierRoots.some((block) => /cache/i.test(`${block.id} ${block.label ?? ''}`)) ||
    Boolean(contract?.blocks?.enabled?.cache);
  const hasQueue =
    modifierRoots.some((block) => /queue/i.test(`${block.id} ${block.label ?? ''}`)) ||
    jobs.length > 0 ||
    Boolean(contract?.blocks?.enabled?.queue);
  const crons = jobs
    .filter((job) => job.trigger === 'schedule' && typeof job.schedule === 'string' && job.schedule.trim())
    .map((job) => job.schedule.trim());
  const wranglerConfig: Record<string, unknown> = {
    $schema: 'node_modules/wrangler/config-schema.json',
    name: `${slug}-${backendFolder}`,
    main: 'worker.js',
    compatibility_date: '2026-12-01',
    compatibility_flags: ['nodejs_compat'],
    observability: { enabled: true },
    vars: configVars,
    d1_databases: [
      {
        binding: 'DB',
        database_name: `${slug}-db`,
        database_id: 'local-dev-placeholder',
        migrations_dir: `../${storeFolder}`,
      },
    ],
    r2_buckets: [{ binding: 'ARCHIVE', bucket_name: `${slug}-archive` }],
  };
  if (hasCache) {
    wranglerConfig.kv_namespaces = [{ binding: 'CACHE', id: 'local-dev-placeholder' }];
  }
  if (hasQueue) {
    wranglerConfig.queues = {
      producers: [{ binding: 'JOBS', queue: `${slug}-jobs` }],
      consumers: [{ queue: `${slug}-jobs`, max_batch_size: 10 }],
    };
  }
  if (crons.length) wranglerConfig.triggers = { crons };
  write(`${backendFolder}/wrangler.jsonc`, `${JSON.stringify(wranglerConfig, null, 2)}\n`);

  /* ---------------- frontend views ---------------- */
  const frontendHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <main>
    <header>
      <p class="kicker">${escapeHtml(interfaceRoot.label)} · ${escapeHtml([interfaceRoot.runtime, interfaceRoot.hosting].filter(Boolean).join(' · ') || 'views')}</p>
      <h1>${escapeHtml(app.headline ?? title)}</h1>
      <p>${escapeHtml(app.description ?? '')}</p>
    </header>
    <section class="controls">
      <label>Role <select id="role-select"></select></label>
      <label>Tenant <input id="tenant-input" value="default"></label>
    </section>
    <nav id="view-tabs" class="tabs" aria-label="Views"></nav>
    <section id="view-root"></section>
    <section class="actions" id="flow-actions"></section>
    <pre id="log" class="log" aria-live="polite"></pre>
  </main>
  <script type="module" src="app.js"></script>
</body>
</html>
`;
  const frontendCss = `:root { --bg: ${bg}; --card: ${card}; --ink: ${ink}; --accent: ${accent}; --display: ${display}; }
* { box-sizing: border-box; }
body { margin: 0; font-family: var(--display); background: var(--bg); color: var(--ink); }
main { max-width: 1040px; margin: 0 auto; padding: 32px 20px; display: grid; gap: 18px; }
header h1 { margin: 4px 0 8px; }
.kicker { text-transform: uppercase; letter-spacing: .08em; font-size: 12px; opacity: .7; }
.controls { display: flex; flex-wrap: wrap; gap: 12px; }
.controls label { display: grid; gap: 4px; font-size: 12px; }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.tabs button, .actions button, form button { background: var(--card); color: var(--ink); border: 1px solid rgba(0,0,0,.12); padding: 8px 12px; border-radius: 8px; font: inherit; cursor: pointer; }
.tabs button.is-active, form button, .actions button.primary { background: var(--accent); color: #fff; border-color: transparent; }
#view-root { display: grid; gap: 12px; }
.card { background: var(--card); border-radius: 12px; padding: 14px; display: grid; gap: 8px; }
table { width: 100%; border-collapse: collapse; background: var(--card); border-radius: 12px; overflow: hidden; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid rgba(0,0,0,.08); font-size: 13px; }
form { display: grid; gap: 10px; background: var(--card); padding: 16px; border-radius: 12px; max-width: 560px; }
label { display: grid; gap: 4px; font-size: 13px; }
input, select { padding: 8px; border: 1px solid rgba(0,0,0,.15); border-radius: 8px; font: inherit; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.log { background: rgba(0,0,0,.06); padding: 10px; border-radius: 8px; font-family: ui-monospace, monospace; font-size: 11px; white-space: pre-wrap; min-height: 44px; }
`;
  const frontendJs = `// ${interfaceRoot.id} — role-aware views for the App Model.
const API = window.TARASKIT_API_URL || '';
const state = { model: null, role: '', tenant: 'default', viewId: '' };
const logEl = document.getElementById('log');
const roleSelect = document.getElementById('role-select');
const tenantInput = document.getElementById('tenant-input');
const tabsEl = document.getElementById('view-tabs');
const rootEl = document.getElementById('view-root');
const actionsEl = document.getElementById('flow-actions');

function log(message) {
  if (logEl) logEl.textContent = message + '\\n' + (logEl.textContent || '');
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Role': state.role,
      'X-Tenant': state.tenant,
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || 'Request failed (' + response.status + ')');
  return data;
}

function currentRole() {
  return (state.model.roles || []).find((role) => role.id === state.role) || null;
}

function visibleViews() {
  const views = state.model.views || [];
  return views.filter((view) => !view.roles || !view.roles.length || view.roles.includes(state.role));
}

function entityFor(id) {
  return (state.model.entities || []).find((entity) => entity.id === id);
}

function fieldValue(field) {
  switch (field.type) {
    case 'number': return 1;
    case 'boolean': return true;
    case 'date': return new Date().toISOString().slice(0, 10);
    case 'enum': return (field.options && field.options[0]) || 'default';
    case 'email': return 'sample@example.com';
    default: return 'Sample ' + (field.label || field.id);
  }
}

function renderRoles() {
  const roles = state.model.roles || [];
  if (!roles.length) {
    roleSelect.innerHTML = '<option value="">public</option>';
    return;
  }
  roleSelect.innerHTML = roles.map((role) => '<option value="' + role.id + '">' + role.name + '</option>').join('');
  state.role = roles[0].id;
  roleSelect.value = state.role;
}

function renderTabs() {
  const views = visibleViews();
  if (!views.some((view) => view.id === state.viewId)) state.viewId = views[0] ? views[0].id : '';
  tabsEl.innerHTML = views
    .map((view) => '<button type="button" data-view="' + view.id + '" class="' + (view.id === state.viewId ? 'is-active' : '') + '">' + view.label + '</button>')
    .join('');
  tabsEl.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      state.viewId = button.dataset.view;
      render();
    });
  });
}

function renderActions() {
  const role = currentRole();
  const actions = role && role.actions ? role.actions : [];
  actionsEl.innerHTML = actions.map((flowId) => '<button type="button" data-flow="' + flowId + '">' + flowId + '</button>').join('');
  actionsEl.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', async () => {
      const flow = (state.model.flows || []).find((entry) => entry.id === button.dataset.flow);
      if (!flow) return;
      const input = {};
      for (const field of flow.input || []) {
        const suggested = field.type === 'date' ? fieldValue(field) : fieldValue(field);
        const answer = window.prompt(field.label || field.id, String(suggested));
        if (answer === null) return;
        input[field.id] = answer;
      }
      try {
        const result = await api('/api/flows/' + flow.id, { method: 'POST', body: JSON.stringify(input) });
        log('Flow ' + flow.id + ': ' + (result.message || 'ok'));
        render();
      } catch (error) {
        log('Flow ' + flow.id + ' failed: ' + error.message);
      }
    });
  });
}

async function renderView(view) {
  const entity = entityFor(view.entity);
  if (!entity) {
    rootEl.innerHTML = '<div class="card">No entity bound to this view.</div>';
    return;
  }
  const fields = (view.fields && view.fields.length ? view.fields : entity.fields.map((field) => field.id))
    .map((id) => entity.fields.find((field) => field.id === id))
    .filter(Boolean);
  if (view.kind === 'form') {
    rootEl.innerHTML =
      '<form id="entity-form"><h2>' + view.label + '</h2>' +
      entity.fields.map((field) => {
        const label = '<label>' + (field.label || field.id) + '<input name="' + field.id + '" data-type="' + field.type + '" value="' + (field.type === 'enum' ? (field.options && field.options[0]) || '' : fieldValue(field)) + '"></label>';
        return label;
      }).join('') +
      '<button type="submit">Save ' + entity.name + '</button></form>';
    rootEl.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = {};
      for (const input of event.target.querySelectorAll('input')) {
        const type = input.dataset.type;
        body[input.name] = type === 'number' ? Number(input.value) : type === 'boolean' ? input.value === 'true' : input.value;
      }
      try {
        const record = await api('/api/' + entity.id, { method: 'POST', body: JSON.stringify(body) });
        log('Created ' + entity.name + ' ' + record.id);
        render();
      } catch (error) {
        log('Create failed: ' + error.message);
      }
    });
    return;
  }
  try {
    const result = await api('/api/' + entity.id);
    const records = result.records || [];
    if (view.kind === 'dashboard') {
      rootEl.innerHTML =
        '<div class="card"><h2>' + view.label + '</h2><p>' + entity.name + ' count: ' + records.length + '</p></div>';
      return;
    }
    if (!records.length) {
      rootEl.innerHTML = '<div class="card">No ' + entity.name + ' records yet.</div>';
      return;
    }
    const shown = view.kind === 'detail' ? records.slice(0, 1) : records;
    rootEl.innerHTML =
      '<table><thead><tr>' + fields.map((field) => '<th>' + (field.label || field.id) + '</th>').join('') + '</tr></thead><tbody>' +
      shown.map((record) => '<tr>' + fields.map((field) => '<td>' + String(record[field.id] ?? '') + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
  } catch (error) {
    rootEl.innerHTML = '<div class="card">Could not load ' + entity.name + ': ' + error.message + '</div>';
  }
}

function render() {
  renderTabs();
  renderActions();
  const view = visibleViews().find((entry) => entry.id === state.viewId);
  if (view) renderView(view);
  else rootEl.innerHTML = '<div class="card">No views for this role.</div>';
}

async function boot() {
  try {
    const result = await api('/api/model');
    state.model = result.model;
    renderRoles();
    roleSelect.addEventListener('change', () => {
      state.role = roleSelect.value;
      render();
    });
    tenantInput.addEventListener('change', () => {
      state.tenant = tenantInput.value || 'default';
      render();
    });
    render();
  } catch (error) {
    rootEl.innerHTML = '<div class="card">Start the backend Worker (wrangler dev) to load the app: ' + error.message + '</div>';
  }
}

boot();
`;
  write(`${frontendFolder}/index.html`, frontendHtml);
  write(`${frontendFolder}/styles.css`, frontendCss);
  write(`${frontendFolder}/app.js`, frontendJs);
  mapBlock(interfaceRoot.id, [`${frontendFolder}/index.html`, `${frontendFolder}/styles.css`, `${frontendFolder}/app.js`], `${interfaceRoot.label} views`);

  /* ---------------- generated tests: real worker + local D1 ---------------- */
  const testLines: string[] = [];
  const testRanges: { key: string; start: number; end: number }[] = [];
  const pushTest = (key: string, titleText: string, body: string[]) => {
    const start = testLines.length + 1;
    testLines.push(`test(${JSON.stringify(titleText)}, async () => {`);
    body.forEach((line) => testLines.push(line));
    testLines.push('});');
    testLines.push('');
    testRanges.push({ key, start, end: testLines.length - 1 });
  };
  const modelImportFromTests = sharedRoot
    ? `../${sharedFolder}/index.js`
    : `../${backendFolder}/model.js`;
  testLines.push(`// Generated model + system tests for ${title}`);
  testLines.push('// Run: node --test tests/model.test.mjs');
  testLines.push("import test from 'node:test';");
  testLines.push("import assert from 'node:assert/strict';");
  testLines.push(`import worker from '../${backendFolder}/worker.js';`);
  testLines.push(`import { createLocalD1 } from '../${backendFolder}/local-d1.js';`);
  testLines.push(`import { MODEL } from '${modelImportFromTests}';`);
  testLines.push('');
  testLines.push('const ENTITIES = MODEL.entities ?? [];');
  testLines.push('const FLOWS = MODEL.flows ?? [];');
  testLines.push('const VIEWS = MODEL.views ?? [];');
  testLines.push('const ROLES = MODEL.roles ?? [];');
  testLines.push('const JOBS = MODEL.jobs ?? [];');
  testLines.push('');
  testLines.push(`const ADMIN = ROLES[0] ? ROLES[0].id : '';`);
  testLines.push(`function makeEnv() { return { DB: createLocalD1() }; }`);
  testLines.push(`async function call(env, path, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Tenant': options.tenant || 'default' };
  if (options.role !== null) headers['X-Role'] = options.role !== undefined ? options.role : ADMIN;
  const response = await worker.fetch(
    new Request('https://app.test' + path, {
      method: options.method || 'GET',
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
    env,
  );
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}`);
  testLines.push(`function sampleValue(field, index = 0) {
  switch (field.type) {
    case 'number': return 1;
    case 'boolean': return true;
    case 'date': return '2026-01-01';
    case 'enum': return (field.options && field.options[0]) || 'default';
    case 'email': return 'sample@example.com';
    case 'tel': return '+1 555 0100';
    case 'json': return {};
    default: return (field.label || field.id) + ' ' + index;
  }
}`);
  testLines.push(`async function createRecord(env, entity, tenant = 'default', depth = 0) {
  const body = {};
  for (const field of entity.fields || []) {
    if (field.type === 'relation') {
      const target = ENTITIES.find((entry) => entry.id === field.relation?.entity);
      if (target && depth < 4) {
        const parent = await createRecord(env, target, tenant, depth + 1);
        body[field.id] = parent.id;
      }
      continue;
    }
    if (field.required) body[field.id] = sampleValue(field);
  }
  for (const field of entity.fields || []) {
    if (field.type !== 'relation' && body[field.id] === undefined && field.type !== 'json') {
      body[field.id] = sampleValue(field);
      break;
    }
  }
  const result = await call(env, '/api/' + entity.id, { method: 'POST', body, tenant });
  assert.equal(result.status, 201, 'create ' + entity.id + ': ' + JSON.stringify(result.body));
  return result.body;
}`);
  testLines.push(`async function seedFlowInput(env, flow, tenant = 'default') {
  const input = {};
  for (const field of flow.input || []) {
    if (field.id === 'id' || field.id.endsWith('_id')) {
      const base = field.id.slice(0, -3);
      const singular = base.replace(/ies$/, 'y');
      const target = ENTITIES.find((entity) => entity.id === base || entity.id === singular || entity.id.replace(/s$/, '') === singular) || ENTITIES[0];
      const record = target ? await createRecord(env, target, tenant) : { id: 'missing' };
      input[field.id] = record.id;
    } else {
      input[field.id] = sampleValue(field);
    }
  }
  return input;
}`);
  testLines.push('');

  pushTest('worker', 'Worker health endpoint responds', [
    '  const env = makeEnv();',
    "  const result = await call(env, '/api/health');",
    '  assert.equal(result.status, 200);',
    '  assert.equal(result.body.ok, true);',
  ]);

  for (const entity of entities) {
    pushTest(`entity:${entity.id}:table`, `Entity ${entity.name ?? entity.id}: table exists in schema`, [
      '  const env = makeEnv();',
      `  const row = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").bind(${JSON.stringify(entity.id)}).first();`,
      `  assert.ok(row, 'table ${entity.id} exists');`,
    ]);
    const firstField = (entity.fields ?? []).find((field: any) => field.type !== 'relation');
    const patchLines: string[] = [];
    if (firstField) {
      const nextExpr =
        firstField.type === 'boolean'
          ? 'false'
          : firstField.type === 'number'
            ? '7'
            : firstField.type === 'enum'
              ? JSON.stringify(firstField.options?.[1] ?? firstField.options?.[0] ?? 'updated')
              : firstField.type === 'date'
                ? "'2026-02-02'"
                : firstField.type === 'email'
                  ? "'updated@example.com'"
                  : "'Updated value'";
      patchLines.push(
        `  const updated = await call(env, '/api/${entity.id}/' + created.id, { method: 'PATCH', body: { ${firstField.id}: ${nextExpr} } });`,
        '  assert.equal(updated.status, 200);',
        `  assert.ok(String(updated.body[${JSON.stringify(firstField.id)}]) === String(${nextExpr}), 'updated field persisted');`,
      );
    }
    pushTest(`entity:${entity.id}`, `Entity ${entity.name ?? entity.id}: CRUD via Worker API`, [
      '  const env = makeEnv();',
      `  const entity = ENTITIES.find((entry) => entry.id === ${JSON.stringify(entity.id)});`,
      '  assert.ok(entity);',
      '  const created = await createRecord(env, entity);',
      `  const list = await call(env, '/api/${entity.id}');`,
      '  assert.equal(list.status, 200);',
      '  assert.ok(list.body.records.some((record) => record.id === created.id));',
      `  const fetched = await call(env, '/api/${entity.id}/' + created.id);`,
      '  assert.equal(fetched.status, 200);',
      ...patchLines,
      `  const removed = await call(env, '/api/${entity.id}/' + created.id, { method: 'DELETE' });`,
      '  assert.equal(removed.status, 200);',
      `  const missing = await call(env, '/api/${entity.id}/' + created.id);`,
      '  assert.equal(missing.status, 404);',
    ]);
    if (entity.tenantScoped) {
      pushTest(`entity:${entity.id}:tenant`, `Entity ${entity.name ?? entity.id}: tenant isolation`, [
        '  const env = makeEnv();',
        `  const entity = ENTITIES.find((entry) => entry.id === ${JSON.stringify(entity.id)});`,
        "  const created = await createRecord(env, entity, 'tenant-a');",
        `  const listA = await call(env, '/api/${entity.id}', { tenant: 'tenant-a' });`,
        '  assert.ok(listA.body.records.some((record) => record.id === created.id));',
        `  const listB = await call(env, '/api/${entity.id}', { tenant: 'tenant-b' });`,
        '  assert.ok(!listB.body.records.some((record) => record.id === created.id));',
        `  const cross = await call(env, '/api/${entity.id}/' + created.id, { tenant: 'tenant-b' });`,
        '  assert.equal(cross.status, 404);',
      ]);
    }
  }

  for (const flow of flows) {
    pushTest(`flow:${flow.id}`, `Flow ${flow.label ?? flow.id}: executes via Worker API`, [
      '  const env = makeEnv();',
      `  const flow = FLOWS.find((entry) => entry.id === ${JSON.stringify(flow.id)});`,
      '  assert.ok(flow, "flow exists");',
      '  assert.ok(flow.steps.length > 0, "flow has steps");',
      '  const input = await seedFlowInput(env, flow);',
      `  const role = ROLES.find((entry) => !entry.actions || !entry.actions.length || entry.actions.includes(${JSON.stringify(flow.id)}));`,
      `  const result = await call(env, '/api/flows/${flow.id}', { method: 'POST', body: input, role: role ? role.id : ADMIN });`,
      '  assert.ok([200, 201].includes(result.status), JSON.stringify(result.body));',
      '  assert.equal(result.body.ok, true);',
    ]);
  }

  for (const role of roles) {
    pushTest(`role:${role.id}`, `Role ${role.name ?? role.id}: only uses known views and actions`, [
      `  const role = ROLES.find((entry) => entry.id === ${JSON.stringify(role.id)});`,
      '  assert.ok(role, "role exists");',
      '  for (const viewId of role.views ?? []) assert.ok(VIEWS.some((view) => view.id === viewId), "view exists: " + viewId);',
      '  for (const actionId of role.actions ?? []) assert.ok(FLOWS.some((flow) => flow.id === actionId), "action exists: " + actionId);',
    ]);
  }

  // Role gate: a flow listed in some role actions is denied to a role that lacks it.
  const gateCase = (() => {
    for (const flow of flows) {
      const listed = roles.filter((role) => (role.actions ?? []).includes(flow.id));
      const denied = roles.find((role) => !(role.actions ?? []).includes(flow.id) && listed.length > 0);
      if (denied && listed.length) return { flow, denied, allowed: listed[0] };
    }
    return null;
  })();
  if (gateCase) {
    pushTest('role-gate', `Role gate: ${gateCase.denied.name ?? gateCase.denied.id} cannot run ${gateCase.flow.id}`, [
      '  const env = makeEnv();',
      `  const flow = FLOWS.find((entry) => entry.id === ${JSON.stringify(gateCase.flow.id)});`,
      '  const input = await seedFlowInput(env, flow);',
      `  const denied = await call(env, '/api/flows/${gateCase.flow.id}', { method: 'POST', body: input, role: ${JSON.stringify(gateCase.denied.id)} });`,
      '  assert.equal(denied.status, 403);',
      `  const allowed = await call(env, '/api/flows/${gateCase.flow.id}', { method: 'POST', body: input, role: ${JSON.stringify(gateCase.allowed.id)} });`,
      '  assert.ok([200, 201].includes(allowed.status), JSON.stringify(allowed.body));',
    ]);
  }

  for (const job of jobs) {
    pushTest(`job:${job.id}`, `Job ${job.label ?? job.id}: scheduled handler runs its flow`, [
      '  const env = makeEnv();',
      `  const result = await worker.scheduled({ scheduledTime: Date.now(), cron: ${JSON.stringify(job.schedule ?? '')} }, env, { waitUntil() {} });`,
      '  assert.ok(Array.isArray(result));',
      `  const entry = result.find((item) => item.job === ${JSON.stringify(job.id)});`,
      '  assert.ok(entry && entry.ok, JSON.stringify(entry));',
      `  const manual = await call(env, '/api/jobs/${job.id}', { method: 'POST', body: {} });`,
      '  assert.equal(manual.status, 200);',
    ]);
  }

  const testsJs = `${testLines.join('\n')}\n`;
  write('tests/model.test.mjs', testsJs);

  const testLoc = (key: string, symbol: string) => {
    const found = testRanges.find((entry) => entry.key === key);
    return found ? [{ file: 'tests/model.test.mjs', start: found.start, end: found.end, symbol }] : [];
  };
  const authTargetId =
    modifierRoots.find((block) => /auth/i.test(`${block.id} ${block.label ?? ''}`))?.id ??
    processorChildren.find((block) => /auth/i.test(`${block.id} ${block.label ?? ''}`))?.id ??
    processorRoot.id;
  const queueTargetId =
    modifierRoots.find((block) => /queue/i.test(`${block.id} ${block.label ?? ''}`))?.id ??
    processorChildren.find((block) => /queue|job|overdue/i.test(`${block.id} ${block.label ?? ''}`))?.id ??
    processorRoot.id;
  const appendTest = (blockId: string, locations: CodeBlockLocation[]) => {
    if (locations.length) blockMap[blockId] = [...(blockMap[blockId] ?? []), ...locations];
  };
  appendTest(processorRoot.id, testLoc('worker', 'worker smoke test'));
  appendTest(authTargetId, testLoc('role-gate', 'role gate test'));
  entities.forEach((entity) => {
    appendTest(storeRoot.id, testLoc(`entity:${entity.id}:table`, `${entity.id} schema test`));
    appendTest(storeRoot.id, testLoc(`entity:${entity.id}`, `${entity.id} CRUD test`));
    if (entity.tenantScoped) appendTest(storeRoot.id, testLoc(`entity:${entity.id}:tenant`, `${entity.id} tenant test`));
  });
  flows.forEach((flow) => appendTest(processorRoot.id, testLoc(`flow:${flow.id}`, `${flow.id} flow test`)));
  roles.forEach((role) => appendTest(authTargetId, testLoc(`role:${role.id}`, `${role.id} role test`)));
  jobs.forEach((job) => appendTest(queueTargetId, testLoc(`job:${job.id}`, `${job.id} job test`)));
  // remove empty keys
  Object.keys(blockMap).forEach((key) => {
    if (!blockMap[key].length) delete blockMap[key];
  });

  /* ---------------- README + code-map ---------------- */
  const readme = `# ${title}

Offline scaffold generated from the TarasKit blueprint (scripted fallback).
Complex apps target **Cloudflare Workers + D1 (SQLite) + KV + R2 + Queues**.

Components:
${customRoots.map((block) => `- **${block.label}** (${block.kind}) — ${block.runtime ?? ''}${block.hosting ? ` · ${block.hosting}` : ''}`).join('\n') || `- **${processorRoot.label}** (processor) · **${storeRoot.label}** (store) · **${interfaceRoot.label}** (interface)`}

Connections:
${connections.map((edge) => `- ${edge.from} → ${edge.to}${edge.protocol ? ` (${edge.protocol})` : ''}`).join('\n') || '- none'}

Constraints:
${constraints.map((constraint) => `- ${constraint}`).join('\n') || '- none'}

Model: ${entities.length} entities · ${flows.length} flows · ${views.length} views · ${roles.length} roles · ${jobs.length} jobs

## Run locally
- Backend Worker: \`cd ${backendFolder} && wrangler dev\` (uses local D1 via the \`DB\` binding; apply \`${storeFolder}/schema.sql\` first with \`wrangler d1 execute ${slug}-db --local --file=../${storeFolder}/schema.sql\`).
- Frontend: serve \`${frontendFolder}/\` with any static server and point \`window.TARASKIT_API_URL\` at the Worker if they run on different origins.
- Tests (Node 22+, no install needed): \`node --test tests/model.test.mjs\` — uses the local D1 adapter (\`node:sqlite\`) against the real Worker.

Bindings in \`${backendFolder}/wrangler.jsonc\`: D1 \`DB\`, R2 \`ARCHIVE\`${hasCache ? ', KV `CACHE`' : ''}${hasQueue ? ', Queues `JOBS`' : ''}${crons.length ? `, cron ${crons.join(' / ')}` : ''}.
`;
  write('README.md', readme);
  write('code-map.json', `${JSON.stringify({ blocks: blockMap }, null, 2)}\n`);
  fileLines.delete('code-map.json');
}

async function runCodegen(session: ProjectSession, contractInput?: unknown, instruction?: string): Promise<void> {
  ensureWorkspace(session);
  if (contractInput && typeof contractInput === 'object') writeContract(session, contractInput);
  const contract = readContract(session) as any;
  if (!contract) {
    const manifest: CodeManifest = {
      status: 'error',
      generatedAt: Date.now(),
      files: [],
      message: 'No project contract yet — commit the brief first.',
    };
    writeCodeManifest(session, manifest);
    emit(session, 'code', manifest.message ?? 'Code generation failed', { code: manifest });
    return;
  }
  const selected = selectedDirectionFromContract(contract);
  if (selected.error) {
    const manifest: CodeManifest = {
      status: 'error',
      generatedAt: Date.now(),
      contractHash: contractFingerprint(contract),
      designId: selected.selectedId || undefined,
      files: [],
      message: selected.error,
    };
    writeCodeManifest(session, manifest);
    emit(session, 'code', manifest.message ?? 'Code generation failed', { code: manifest });
    return;
  }

  const appDir = codeDirPath(session);
  // NEVER wipe app/: coding agents accumulate work. Updates happen in place.
  mkdirSync(appDir, { recursive: true });
  const previousManifest = readCodeManifest(session);
  const existingFiles = listAppFiles(appDir);
  const beforeAppHash = appContentFingerprint(session);
  const hadAgentCode = existingFiles.length > 0 && Boolean(previousManifest.agent && previousManifest.agent !== 'scripted');
  const previousAligned = readAlignedContract(session);
  const summary = summarizeContractChanges(previousAligned, contract);
  const changeLines = previousAligned ? summary.lines : [];

  if (previousAligned && !summary.changed && !instruction && existingFiles.length > 0) {
    const alignedManifest: CodeManifest = {
      ...previousManifest,
      status: 'ready',
      generatedAt: Date.now(),
      contractHash: contractFingerprint(contract),
      designId: contract?.design?.designId,
      files: existingFiles,
      ...(previousManifest.blockMap ? { blockMap: previousManifest.blockMap } : {}),
      ...(previousManifest.modelMap ? { modelMap: previousManifest.modelMap } : {}),
    };
    writeCodeManifest(session, alignedManifest);
    emit(session, 'code', 'App code already aligned — nothing changed in the blueprint.', { code: alignedManifest });
    return;
  }

  const fileHints: string[] = [];
  const addHint = (locations: CodeBlockLocation[] | undefined) => {
    (locations ?? []).forEach((location) => {
      if (!fileHints.includes(location.file)) fileHints.push(location.file);
    });
  };
  summary.areas.forEach((area) => {
    const match = area.match(/^blocks\.([a-z0-9-]+)$/i);
    if (match) {
      addHint(previousManifest.blockMap?.[match[1]]);
      return;
    }
    const modelMatch = area.match(/^model\.(entities|flows|views|roles|jobs|integrations)$/);
    if (modelMatch) {
      const prefix = `${modelMatch[1].slice(0, -1)}:`;
      Object.entries(previousManifest.modelMap ?? {}).forEach(([key, locations]) => {
        if (key.startsWith(prefix)) addHint(locations);
      });
      const fallbackBlock =
        modelMatch[1] === 'entities'
          ? 'storage'
          : modelMatch[1] === 'views'
            ? 'ui'
            : modelMatch[1] === 'roles'
              ? 'auth'
              : modelMatch[1] === 'jobs'
                ? 'queue'
                : 'processing';
      addHint(previousManifest.blockMap?.[fallbackBlock]);
    }
  });
  if (previousAligned && summary.changed) {
    emit(
      session,
      'thinking',
      `Changed since last aligned code: ${summary.lines.slice(0, 6).join(' · ')}${summary.lines.length > 6 ? ' …' : ''}`,
    );
  }

  const generating: CodeManifest = {
    ...previousManifest,
    status: 'generating',
    files: previousManifest.files?.length ? previousManifest.files : existingFiles,
  };
  writeCodeManifest(session, generating);
  emit(session, 'code', existingFiles.length ? 'Updating app code in place…' : 'Scaffolding app code…', { code: generating });

  let builderTimedOut = false;
  if (opencodeAvailable) {
    const driftFiles = codeDriftFiles(session, previousManifest);
    const driftNote = driftFiles.length
      ? `${instruction ? `${instruction}\n\n` : ''}Existing code-only edits outside the blueprint (preserve them unless the blueprint contradicts them, and report conflicts): ${driftFiles.slice(0, 12).join(', ')}${driftFiles.length > 12 ? ' …' : ''}`
      : instruction;
    const prompt = buildBuilderPrompt(contract, selected.direction, {
      existingFiles: existingFiles.map((file) => file.path),
      instruction: driftNote,
      changes: changeLines,
      fileHints,
    });
    const result = await runOpencode(session, prompt, undefined, {
      agent: 'taraskit-builder',
      adoptSession: false,
      codegen: true,
      timeoutMs: buildTimeoutFor(contract),
    });
    builderTimedOut = Boolean(result?.timedOut);
  } else if (hadAgentCode) {
    // Scripted template must never overwrite real agent-written code.
    writeCodeManifest(session, previousManifest);
    const message = 'Existing app code was written by an agent — start the orchestrator with OpenCode to update it in place.';
    emit(session, 'code', message, { code: previousManifest });
    return;
  } else if (systemBlocksOf(contract).length > 0 || isRichModel(contract)) {
    writeScriptedSystemApp(contract, appDir);
  } else {
    writeScriptedApp(contract, appDir);
  }

  const files = listAppFiles(appDir);
  const finalContract = (readContract(session) as any) ?? contract;
  const afterAppHash = appContentFingerprint(session);
  const changed = afterAppHash !== beforeAppHash;
  const blockMap = readBlockMap(session);
  const modelMap = syncModelMap(session, finalContract, blockMap);

  if (opencodeAvailable && builderTimedOut) {
    if (!changed) {
      // Nothing changed before the time limit: keep the previous code and its old fingerprint
      // so the studio still shows Code not aligned instead of pretending success.
      if (previousManifest.status === 'ready' && files.length > 0) writeCodeManifest(session, previousManifest);
      const message = 'The builder timed out before changing any files — existing code was kept. Run /code again to align it.';
      emit(session, 'code', message, { code: previousManifest.status === 'ready' ? previousManifest : generating });
      return;
    }
    // Partial progress: keep the files written so far, but do NOT advance the aligned
    // contract fingerprint — the app stays "Code not aligned" until a full run finishes.
    const partialFiles = listAppFiles(appDir);
    const partialManifest: CodeManifest = {
      status: partialFiles.length ? 'ready' : 'error',
      generatedAt: Date.now(),
      contractHash: previousManifest.contractHash,
      designId: previousManifest.designId,
      agent: 'taraskit-builder',
      files: partialFiles,
      ...(blockMap ? { blockMap } : {}),
      ...(modelMap ? { modelMap } : {}),
      ...(computeOrphanFiles(partialFiles, blockMap).length
        ? { orphanFiles: computeOrphanFiles(partialFiles, blockMap) }
        : {}),
      message: 'The builder timed out before finishing — partial changes were kept. Run /code to continue.',
    };
    writeCodeManifest(session, partialManifest);
    emit(session, 'code', partialManifest.message ?? 'Code generation timed out', { code: partialManifest });
    gitCommitWorkspace(session, 'code: partial update (builder timed out)');
    return;
  }

  const ok = files.length > 0;
  const orphanFiles = computeOrphanFiles(files, blockMap);
  const manifest: CodeManifest = {
    status: ok ? 'ready' : 'error',
    generatedAt: Date.now(),
    contractHash: contractFingerprint(finalContract),
    designId: finalContract?.design?.designId,
    agent: opencodeAvailable ? 'taraskit-builder' : 'scripted',
    files,
    ...(blockMap ? { blockMap } : {}),
    ...(modelMap ? { modelMap } : {}),
    ...(orphanFiles.length ? { orphanFiles } : {}),
    ...(ok
      ? {}
      : {
          message: opencodeAvailable
            ? 'The builder agent did not finish writing files into app/ (it may have hit the time limit). Run /code again.'
            : 'OpenCode is not available — app code generation needs the orchestrator in opencode mode.',
        }),
  };
  writeCodeManifest(session, manifest);
  if (ok) writeAlignedContract(session, finalContract);
  if (ok) {
    const verb = existingFiles.length ? 'updated in place' : 'generated';
    emit(session, 'code', `App code ${verb} · ${files.length} file${files.length === 1 ? '' : 's'}`, { code: manifest });
    gitCommitWorkspace(session, existingFiles.length ? 'code: align app with blueprint' : 'code: scaffold app from blueprint');
  } else {
    emit(session, 'code', manifest.message ?? 'Code generation failed', { code: manifest });
  }
}

/* --------------------------------------------------------------------------
   Side-by-side sync: watch workspace files changed by an external agent harness
   -------------------------------------------------------------------------- */

const WATCH_INTERVAL_MS = Number(process.env.TARASKIT_WATCH_MS ?? 1500);

function pollWorkspaceChanges() {
  for (const session of sessions.values()) {
    if (session.busy || session.subscribers.size === 0) continue;
    if (!session.watch) session.watch = snapshotWatchState(session);
    const watch = session.watch;
    try {
      // 1. External edit of the blueprint contract (via taraskit-mcp or editor).
      const contractText = readTextIfExists(contractPath(session));
      if (contractText && contractText !== watch.contractText) {
        watch.contractText = contractText;
        try {
          const parsed = JSON.parse(contractText);
          emit(session, 'contract', 'Blueprint updated from workspace', { contract: parsed });
        } catch {
          // ignore partially-written/invalid contract; next poll retries
        }
      }

      // 2. Shared history / test results written by an external agent (MCP commit_snapshot / run_tests).
      const historyText = readTextIfExists(historyPath(session));
      if (historyText !== watch.historyText) {
        watch.historyText = historyText;
        emit(session, 'history', 'History synced from workspace', { history: readHistoryEntries(session) });
      }
      const testsText = readTextIfExists(testsPath(session));
      if (testsText !== watch.testsText) {
        watch.testsText = testsText;
        const tests = readTests(session);
        if (tests) emit(session, 'tests', 'Test results synced from workspace', { tests });
      }

      // 3. External edit of the code manifest or app files (scaffold/update from another harness).
      const manifestText = readTextIfExists(codeManifestPath(session));
      const appHash = appContentFingerprint(session);
      if (manifestText && manifestText !== watch.manifestText) {
        watch.manifestText = manifestText;
        watch.appHash = appHash;
        try {
          const manifest = JSON.parse(manifestText) as CodeManifest;
          if (manifest?.status) {
            const count = manifest.files?.length ?? 0;
            emit(
              session,
              'code',
              manifest.status === 'ready'
                ? `App code updated · ${count} file${count === 1 ? '' : 's'}`
                : manifest.message ?? 'Code state updated',
              { code: manifest },
            );
          }
        } catch {
          // ignore malformed manifest
        }
      } else if (appHash !== watch.appHash) {
        // Debounce external app edits: wait for the workspace to stay quiet before
        // marking code ready/aligned (prevents mid-run partial writes from a CLI agent).
        if (!session.pendingAppChange || session.pendingAppChange.hash !== appHash) {
          session.pendingAppChange = { hash: appHash, since: Date.now() };
        } else if (Date.now() - session.pendingAppChange.since >= 2500) {
          const settledHash = session.pendingAppChange.hash;
          session.pendingAppChange = undefined;
          watch.appHash = settledHash;
          const contract = readContract(session) as any;
          if (appHash && contract) {
            const files = listAppFiles(codeDirPath(session));
            const blockMap = readBlockMap(session);
            const modelMap = syncModelMap(session, contract, blockMap);
            const previous = readCodeManifest(session);
            const hadBaseline = previous.status === 'ready' && Boolean(previous.appHash);
            const orphanFiles = computeOrphanFiles(files, blockMap);
            const manifest: CodeManifest = {
              status: 'ready',
              generatedAt: previous.generatedAt ?? Date.now(),
              // With an existing baseline, keep the old blueprint fingerprint so a code-only
              // edit never silently claims the blueprint is aligned.
              contractHash: hadBaseline ? previous.contractHash : contractFingerprint(contract),
              designId: hadBaseline ? previous.designId : contract?.design?.designId,
              agent: 'external-agent',
              files,
              ...(blockMap ? { blockMap } : {}),
              ...(modelMap ? { modelMap } : {}),
              ...(orphanFiles.length ? { orphanFiles } : {}),
              ...(hadBaseline
                ? { appHash: previous.appHash, ...(previous.baselineFiles ? { baselineFiles: previous.baselineFiles } : {}) }
                : {}),
            };
            const drifted = codeDriftFiles(session, manifest);
            if (drifted.length) manifest.codeOnlyEdits = drifted;
            writeCodeManifest(session, manifest, { keepBaseline: true });
            if (!hadBaseline) writeAlignedContract(session, contract);
            emit(
              session,
              'code',
              drifted.length
                ? `Code edited outside the blueprint · ${drifted.length} file${drifted.length === 1 ? '' : 's'}`
                : `App code updated · ${files.length} file${files.length === 1 ? '' : 's'}`,
              { code: manifest },
            );
          }
        }
      }
    } catch {
      // watcher is best-effort; never break the session
    }
  }
}

/* --------------------------------------------------------------------------
   Scripted mode (deterministic, offline)
   -------------------------------------------------------------------------- */

function scriptedReply(command: string): { thinking: string[]; output: string; success: string } {
  if (command.startsWith('/')) {
    const verb = command.split(/\s+/)[0];
    return {
      thinking: ['reading brief, docs + context…', `validating ${verb} against the contract…`],
      output: `Orchestrator (scripted): “${command}” received. Block edits are applied in the studio in this mode.`,
      success: 'Applied to the project',
    };
  }
  return {
    thinking: ['reading brief, docs + context…', 'matching intent to studio actions…'],
    output: `Orchestrator (scripted): “${command}” received.`,
    success: 'Applied to the project',
  };
}

async function runScripted(session: ProjectSession, command: string) {
  if (session.mode === 'plan') {
    const thinking = ['reading brief, contract + docs (read-only)…', 'drafting a plan — no changes made…'];
    for (const step of thinking) {
      emit(session, 'thinking', step);
      await wait(180);
    }
    emit(
      session,
      'output',
      `Plan mode (scripted): “${command}” — read-only proposal. Nothing in the blueprint or app code changed.`,
    );
    emit(session, 'success', 'Plan ready — /build to apply');
    return;
  }
  const plan = scriptedReply(command);
  for (const step of plan.thinking) {
    emit(session, 'thinking', step);
    await wait(180);
  }
  emit(session, 'output', plan.output);
  emit(session, 'success', plan.success);
}

/* --------------------------------------------------------------------------
   OpenCode mode: `opencode run --agent <agent> --format json`
   -------------------------------------------------------------------------- */

function summarizeTool(part: any): string {
  const toolCalls = part?.state?.metadata?.metadata?.toolCalls ?? part?.state?.metadata?.toolCalls;
  if (Array.isArray(toolCalls) && toolCalls.length) {
    const names = toolCalls.map((call: any) => String(call?.tool ?? '')).filter(Boolean);
    if (names.length) return `→ ${[...new Set(names)].join(', ')}`;
  }
  return `→ ${part?.tool ?? 'tool'}`;
}

function readModelsCache(): any | null {
  try {
    if (!existsSync(MODELS_CACHE)) return null;
    return JSON.parse(readFileSync(MODELS_CACHE, 'utf8'));
  } catch {
    return null;
  }
}

function contextLimitFor(provider: string | null, model: string | null): number | null {
  if (!provider || !model) return null;
  const cache = readModelsCache();
  const entry = cache?.[provider]?.models?.[model];
  const limit = entry?.limit?.context;
  return typeof limit === 'number' ? limit : null;
}

function modelFromOpencodeDb(sessionId: string | null): { provider: string; model: string } | null {
  if (!sessionId) return null;
  try {
    // node:sqlite is available in Node 22; keep it optional so the orchestrator never crashes.
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    if (!existsSync(OPENCODE_DB)) return null;
    const db = new DatabaseSync(OPENCODE_DB, { readOnly: true });
    const row = db
      .prepare(
        "select json_extract(data,'$.model.providerID') as provider, json_extract(data,'$.model.id') as model from session_message where session_id = ? and json_extract(data,'$.model.id') is not null order by seq desc limit 1",
      )
      .get(sessionId) as { provider?: string; model?: string } | undefined;
    db.close();
    if (row?.provider && row?.model) return { provider: row.provider, model: row.model };
  } catch {
    // db may be locked or schema may differ — model is best-effort
  }
  return null;
}

let require: NodeRequire;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require = (await import('node:module')).createRequire(import.meta.url);
} catch {
  require = ((() => undefined) as unknown) as NodeRequire;
}

function listOpencodeModels(): string[] {
  try {
    const result = spawnSync(OPENCODE_BIN, ['models'], { encoding: 'utf8', timeout: 12000 });
    if (result.status !== 0) return [];
    return result.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.includes('/'));
  } catch {
    return [];
  }
}

function listAgents(session: ProjectSession): string[] {
  const agents = new Set<string>(['build', 'plan', 'general', 'explore']);
  try {
    const dir = join(REPO_ROOT, '.opencode', 'agents');
    readdirSync(dir)
      .filter((file) => file.endsWith('.md'))
      .forEach((file) => agents.add(file.replace(/\.md$/, '')));
  } catch {
    // ignore
  }
  agents.add(session.agent);
  return [...agents];
}

function parseModelChoice(value: string, models: string[]): string | null {
  const clean = value.trim();
  if (!clean) return null;
  if (models.includes(clean)) return clean;
  const matches = models.filter((model) => model === clean || model.endsWith(`/${clean}`) || model.includes(clean));
  if (matches.length === 1) return matches[0];
  return matches.length > 1 ? matches[0] : clean;
}

const TUI_ONLY = new Set([
  'themes',
  'settings',
  'connect',
  'login',
  'auth',
  'update',
  'restart',
  'pair',
  'web',
  'reload',
  'highlights',
  'debug',
  'diff',
  'terminal',
  'editor',
  'usage',
  'stats',
  'plugins',
  'variants',
  'thinking',
  'effort',
  'timeline',
  'fork',
  'rename',
  'open',
  'projects',
  'project',
  'worktrees',
  'cd',
  'details',
  'share',
  'unshare',
  'undo',
  'redo',
  'compact',
  'summarize',
]);

async function handleSlashCommand(session: ProjectSession, command: string): Promise<boolean> {
  const match = command.match(/^\/(\S+)\s*(.*)$/s);
  if (!match) return false;
  const verb = match[1].toLowerCase();
  const rest = match[2].trim();
  const output = (text: string) => emit(session, 'output', text);
  const info = (text: string) => emit(session, 'info', text);
  const done = (text = 'Done') => emit(session, 'success', text);

  switch (verb) {
    case 'help':
    case '?': {
      output(
        [
          'TarasKit: /add /move /role /port /unport /remove /blocks /validate /context /commit',
          'Mode: /plan (read-only analysis + proposals) · /build (apply changes)',
          'Session: /new /sessions /status /models [provider/model] /agents [name] /btw <question> /init',
          'Inspect: /mcps /skills /compact',
          'Window: /clear /copy /export /exit',
          'TUI-only (use the OpenCode TUI): /themes /settings /connect /update /restart /pair /reload /highlights /debug /diff /usage /stats /plugins /variants /timeline /fork /rename /open /worktrees /cd /undo /redo /share',
        ].join('\n'),
      );
      done();
      return true;
    }
    case 'plan':
    case 'build': {
      const mode: CoopMode = verb === 'plan' ? 'plan' : 'build';
      applySessionMode(session, mode);
      info(
        mode === 'plan'
          ? 'Plan mode — read-only analysis and proposals. Nothing is changed; /build to apply.'
          : 'Build mode — changes apply to the blueprint and app code.',
      );
      done(mode === 'plan' ? 'Mode: plan (read-only)' : 'Mode: build (changes apply)');
      return true;
    }
    case 'new':
    case 'clear': {
      session.opencodeSessionId = null;
      session.metrics = freshMetrics(session.agent);
      session.metrics.mode = session.mode;
      persistSession(session);
      emitMetrics(session);
      info('New OpenCode session — the next message starts fresh context.');
      done();
      return true;
    }
    case 'sessions':
    case 'resume':
    case 'continue': {
      const lines = [...sessions.values()].map(
        (entry) => `${entry.projectId === session.projectId ? '*' : ' '} ${entry.projectId} · ${entry.opencodeSessionId ?? 'no session yet'}`,
      );
      output(lines.join('\n'));
      done();
      return true;
    }
    case 'status': {
      const m = session.metrics;
      output(
        [
          `project   ${session.projectId}`,
          `workspace ${session.workspaceDir}`,
          `agent     ${session.agent}`,
          `mode      ${session.mode}`,
          `model     ${m.provider && m.model ? `${m.provider}/${m.model}` : session.model ?? 'opencode default'}`,
          `session   ${session.opencodeSessionId ?? 'none'}`,
          `busy      ${session.busy ? 'yes' : 'no'}`,
          `tokens    in ${m.tokensIn} · out ${m.tokensOut} · cache ${m.cacheRead}`,
          `cost      $${m.cost.toFixed(4)}`,
          `context   ${m.contextTokens}${m.contextLimit ? ` / ${m.contextLimit}` : ''}`,
        ].join('\n'),
      );
      done();
      return true;
    }
    case 'models':
    case 'mo': {
      const models = listOpencodeModels();
      if (!rest) {
        const current = session.metrics.provider && session.metrics.model ? `${session.metrics.provider}/${session.metrics.model}` : session.model ?? 'opencode default';
        output(
          [
            `current: ${current}`,
            ...models.slice(0, 12),
            models.length > 12 ? `… ${models.length - 12} more — use /models <provider/model>` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        );
        done();
        return true;
      }
      const chosen = parseModelChoice(rest, models);
      if (!chosen) {
        emit(session, 'error', 'No model matched that name.');
        return true;
      }
      session.model = chosen;
      const [provider, ...modelParts] = chosen.split('/');
      if (provider && modelParts.length) {
        session.metrics.provider = provider;
        session.metrics.model = modelParts.join('/');
        session.metrics.contextLimit = contextLimitFor(provider, modelParts.join('/'));
      }
      persistSession(session);
      emitMetrics(session);
      done(`Model set to ${chosen}`);
      return true;
    }
    case 'agents': {
      const agents = listAgents(session);
      if (!rest) {
        output(agents.map((name) => `${name === session.agent ? '*' : ' '} ${name}`).join('\n'));
        done();
        return true;
      }
      if (!agents.includes(rest)) {
        emit(session, 'error', `Unknown agent “${rest}”. Try /agents`);
        return true;
      }
      session.agent = rest;
      session.metrics.agent = rest;
      persistSession(session);
      emitMetrics(session);
      done(`Agent set to ${rest}`);
      return true;
    }
    case 'mcps': {
      try {
        const result = spawnSync(OPENCODE_BIN, ['mcp', 'list'], { cwd: session.workspaceDir, encoding: 'utf8', timeout: 12000 });
        output((result.stdout || result.stderr || 'no MCP servers').trim());
      } catch (error) {
        emit(session, 'error', error instanceof Error ? error.message : String(error));
      }
      done();
      return true;
    }
    case 'skills': {
      try {
        const dir = join(REPO_ROOT, '.opencode', 'skills');
        const names = readdirSync(dir).filter((entry) => existsSync(join(dir, entry, 'SKILL.md')));
        output(names.length ? names.map((name) => `• ${name}`).join('\n') : 'No skills found.');
      } catch {
        output('No skills found.');
      }
      done();
      return true;
    }
    case 'init': {
      if (session.mode === 'plan') {
        emit(session, 'error', 'Plan mode is read-only — /init writes AGENTS.md. Switch to /build to apply changes.');
        return true;
      }
      try {
        ensureWorkspace(session);
        const contract = readContract(session) as any;
        const title = contract?.app?.title ?? session.projectId;
        const lines = [
          `# ${title} — TarasKit workspace`,
          '',
          `Project: ${session.projectId}`,
          `Contract: .taraskit/project.json (schemaVersion ${contract?.schemaVersion ?? '0.1.0'})`,
          '',
          'Use the taraskit MCP tools to read and change the contract: get_project, get_spec, update_app,',
          'set_design_directions, list_blocks, add_block, update_block, add_modifier, remove_block, validate, compile, run_tests, commit_snapshot.',
        ];
        writeFileSync(join(session.workspaceDir, 'AGENTS.md'), `${lines.join('\n')}\n`);
        done('Wrote AGENTS.md in the project workspace.');
      } catch (error) {
        emit(session, 'error', error instanceof Error ? error.message : String(error));
      }
      return true;
    }
    case 'btw': {
      if (!rest) {
        emit(session, 'error', 'Usage: /btw <question>');
        return true;
      }
      if (!opencodeAvailable) {
        info('OpenCode is not available in scripted mode.');
        done();
        return true;
      }
      const savedSession = session.opencodeSessionId;
      const savedBusy = session.busy;
      // Side question: fresh session, does not replace the project session.
      await runOpencode(session, `Side question — answer briefly and do not modify any files or the project: ${rest}`, undefined, {
        adoptSession: false,
        agent: session.agent,
        model: session.model,
        sideQuestion: true,
      });
      session.opencodeSessionId = savedSession;
      session.busy = savedBusy;
      persistSession(session);
      emitMetrics(session);
      done();
      return true;
    }
    default:
      if (TUI_ONLY.has(verb)) {
        info(`/${verb} is an OpenCode TUI command — not available in the Co-op window.`);
        done();
        return true;
      }
      emit(session, 'error', `Unknown command /${verb} — type /help`);
      return true;
  }
}

interface RunOptions {
  adoptSession?: boolean;
  agent?: string;
  model?: string | null;
  sideQuestion?: boolean;
  codegen?: boolean;
  timeoutMs?: number;
}

async function runOpencode(session: ProjectSession, command: string, context?: string, options: RunOptions = {}): Promise<{ timedOut: boolean }> {
  ensureWorkspace(session);
  const planMode = session.mode === 'plan' && !options.codegen && !options.sideQuestion;
  let message = context ? `${context}\n\n${command}` : command;
  // Inject what changed since the last aligned code so Co-op focuses on the delta.
  if (!options.codegen && !options.sideQuestion) {
    const aligned = readAlignedContract(session);
    const current = readContract(session);
    if (aligned && current) {
      const delta = summarizeContractChanges(aligned, current);
      if (delta.changed) {
        message += `\n\n[Blueprint changes since the last aligned app code — use this to focus your work, only read what you need: ${delta.lines.slice(0, 12).join(' · ')}]`;
      }
    }
    const manifest = readCodeManifest(session);
    const driftFiles = codeDriftFiles(session, manifest);
    if (driftFiles.length) {
      const sample = driftFiles.slice(0, 12).join(', ') + (driftFiles.length > 12 ? ' …' : '');
      message += `\n\n[Code edited outside the blueprint since the last aligned snapshot: ${sample} — preserve these edits; if they change intended behavior, update the blueprint with the taraskit MCP tools first.]`;
    }
  }
  if (planMode) {
    message += '\n\n[Mode: plan — read-only. Analyze and propose a concrete plan with the exact commands or tools you would use; do not change the contract, files or code. End with /build to apply.]';
  }
  const agent = options.agent ?? (planMode ? COOP_PLAN_AGENT : session.agent);
  const model = options.model === undefined ? session.model : options.model;
  const args = ['run', '--agent', agent, '--format', 'json', '--auto', '--thinking'];
  if (model) args.push('--model', model);
  if (session.opencodeSessionId && options.adoptSession !== false) args.push('--session', session.opencodeSessionId);
  args.push(message);

  const before = JSON.stringify(readContract(session) ?? null);
  const beforeContractRaw = readTextIfExists(contractPath(session));
  const beforeApp = options.sideQuestion || options.codegen ? '' : appContentFingerprint(session);
  const child = spawn(OPENCODE_BIN, args, {
    cwd: session.workspaceDir,
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  session.activeOpencode = child;
  updateWriteLockChild(session, child.pid);

  const stderrLines: string[] = [];
  let timedOut = false;
  const timeoutMs = options.timeoutMs ?? RUN_TIMEOUT_MS;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
  }, timeoutMs);

  const metrics = options.sideQuestion || options.codegen ? null : session.metrics;
  if (metrics) {
    metrics.agent = agent;
    metrics.mode = session.mode;
  }
  if (metrics && model) {
    const [provider, ...parts] = model.split('/');
    if (provider && parts.length) {
      metrics.provider = provider;
      metrics.model = parts.join('/');
      metrics.contextLimit = contextLimitFor(provider, parts.join('/'));
    }
  }

  const rl = createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    let event: any;
    try {
      event = JSON.parse(text);
    } catch {
      return;
    }
    if (event?.sessionID && !session.opencodeSessionId && options.adoptSession !== false) {
      session.opencodeSessionId = String(event.sessionID);
      persistSession(session);
    }
    if (event.type === 'reasoning' && typeof event.part?.text === 'string') {
      const reasoning = event.part.text.replace(/\s+/g, ' ').trim();
      if (reasoning) emit(session, 'thinking', reasoning.length > 260 ? `${reasoning.slice(0, 257)}…` : reasoning);
    } else if (event.type === 'tool_use') {
      emit(session, 'thinking', summarizeTool(event.part));
    } else if (event.type === 'text' && typeof event.part?.text === 'string') {
      const reply = event.part.text.trim();
      if (reply) emit(session, 'output', reply);
    } else if (event.type === 'step_finish' && event.part && metrics) {
      const part = event.part;
      const tokens = part.tokens ?? {};
      const cache = tokens.cache ?? {};
      metrics.tokensIn += Number(tokens.input ?? 0);
      metrics.tokensOut += Number(tokens.output ?? 0);
      metrics.tokensReasoning += Number(tokens.reasoning ?? 0);
      metrics.cacheRead += Number(cache.read ?? 0);
      metrics.cacheWrite += Number(cache.write ?? 0);
      metrics.cost += Number(part.cost ?? 0);
      metrics.steps += 1;
      metrics.contextTokens = Number(tokens.input ?? 0) + Number(cache.read ?? 0) + Number(cache.write ?? 0);
    } else if (event.type === 'error') {
      const detail = event.error?.message ?? event.part?.text ?? JSON.stringify(event.error ?? event);
      emit(session, 'error', String(detail));
    }
  });
  const errRl = createInterface({ input: child.stderr });
  errRl.on('line', (line) => {
    if (line.trim()) stderrLines.push(line.trim());
  });

  await new Promise<void>((resolvePromise) => {
    child.on('close', () => {
      if (session.activeOpencode === child) session.activeOpencode = undefined;
      resolvePromise();
    });
    child.on('error', (error) => {
      stderrLines.push(error.message);
      if (session.activeOpencode === child) session.activeOpencode = undefined;
      resolvePromise();
    });
  });
  clearTimeout(timer);
  rl.close();
  errRl.close();

  if (timedOut) {
    // Codegen decides success from the files written: a builder that timed out after writing the app is still usable.
    if (!options.codegen) emit(session, 'error', `OpenCode run timed out after ${Math.round(timeoutMs / 1000)}s`);
    return { timedOut: true };
  }

  if (metrics) {
    if (!session.model) {
      const detected = modelFromOpencodeDb(session.opencodeSessionId);
      if (detected) {
        metrics.provider = detected.provider;
        metrics.model = detected.model;
        metrics.contextLimit = contextLimitFor(detected.provider, detected.model);
      }
    }
    persistSession(session);
    emitMetrics(session);
  }

  const after = readContract(session);
  const contractChanged = Boolean(after) && JSON.stringify(after) !== before;
  if (contractChanged && !options.sideQuestion) {
    if (planMode) {
      // Read-only guard: restore the contract snapshot if the agent touched it anyway.
      try {
        if (beforeContractRaw) writeFileSync(contractPath(session), beforeContractRaw);
        else writeContract(session, JSON.parse(before || 'null'));
      } catch {
        // best effort — the plan agent already denies mutating tools
      }
      emit(session, 'error', 'Plan mode is read-only — contract changes were reverted. Switch to /build to apply them.');
    } else {
      emit(session, 'contract', 'Project contract updated', { contract: after });
    }
  }
  // Chat-driven code scaffold: if the agent wrote/updated files in app/, refresh the manifest so
  // the studio sees the new code and its blueprint fingerprint (alignment stays simple).
  if (!options.sideQuestion && !options.codegen && !planMode) {
    const afterApp = appContentFingerprint(session);
    if (afterApp && afterApp !== beforeApp) {
      const finalContract = readContract(session) as any;
      const files = listAppFiles(codeDirPath(session));
      const blockMap = readBlockMap(session);
      const modelMap = syncModelMap(session, finalContract, blockMap);
      const manifest: CodeManifest = {
        status: 'ready',
        generatedAt: Date.now(),
        contractHash: finalContract ? contractFingerprint(finalContract) : undefined,
        designId: finalContract?.design?.designId,
        agent,
        files,
        ...(blockMap ? { blockMap } : {}),
        ...(modelMap ? { modelMap } : {}),
        ...(computeOrphanFiles(files, blockMap).length
          ? { orphanFiles: computeOrphanFiles(files, blockMap) }
          : {}),
      };
      writeCodeManifest(session, manifest);
      if (finalContract) writeAlignedContract(session, finalContract);
      emit(session, 'code', `App code updated · ${files.length} file${files.length === 1 ? '' : 's'}`, { code: manifest });
    }
  }
  if (stderrLines.length && !after && !options.sideQuestion) {
    emit(session, 'error', stderrLines.slice(-3).join(' · '));
    return { timedOut: false };
  }
  if (!options.sideQuestion && !options.codegen) {
    const afterRun = readContract(session);
    const afterChanged = JSON.stringify(afterRun ?? null) !== before;
    const appChanged = Boolean(appContentFingerprint(session)) && appContentFingerprint(session) !== beforeApp;
    if (!planMode && (afterChanged || appChanged)) {
      const short = command.split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 72);
      gitCommitWorkspace(session, `ai: ${short || 'update project'}`);
    }
    if (planMode && appChanged) {
      emit(session, 'info', 'Plan mode — file edits are not applied; switch to /build to make changes.');
    }
    emit(session, 'success', planMode ? 'Plan ready — /build to apply' : 'Applied to the project');
  }
  return { timedOut: false };
}

/** One-shot read-only AI pseudocode for a single file (fresh session, never touches the project). */
function cleanPseudocodeReply(text: string): string {
  let out = text.trim();
  const fenced = out.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fenced) out = fenced[1].trim();
  return out;
}

async function pseudocodeFromAi(session: ProjectSession, file: string, content: string): Promise<string | null> {
  if (!opencodeAvailable) return null;
  const clipped = content.length > 60000 ? `${content.slice(0, 60000)}\n… (truncated)` : content;
  const prompt = [
    `File: ${file}`,
    '',
    'Convert this source file into short numbered pseudocode for a developer reading the project.',
    'Output only the pseudocode — no markdown fences, no preamble, no explanation.',
    'Rules: 3–10 words per step; indent nested blocks; capture inputs, validation, branches, state/database changes, external calls and responses; ignore boilerplate; keep original names; max ~80 steps.',
    '',
    clipped,
  ].join('\n');
  const args = ['run', '--agent', 'taraskit-pseudocoder', '--format', 'json', '--auto'];
  if (session.model) args.push('--model', session.model);
  args.push(prompt);
  return new Promise<string | null>((resolvePromise) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(OPENCODE_BIN, args, { cwd: session.workspaceDir, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      resolvePromise(null);
      return;
    }
    const parts: string[] = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, 60000);
    const rl = createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      const text = line.trim();
      if (!text) return;
      let event: any;
      try {
        event = JSON.parse(text);
      } catch {
        return;
      }
      if (event?.type === 'text' && typeof event.part?.text === 'string') parts.push(event.part.text);
    });
    const errRl = createInterface({ input: child.stderr });
    errRl.on('line', () => undefined);
    const finish = (value: string | null) => {
      clearTimeout(timer);
      rl.close();
      errRl.close();
      resolvePromise(value);
    };
    child.on('close', () => {
      const reply = cleanPseudocodeReply(parts.join('\n'));
      finish(!timedOut && reply ? reply : null);
    });
    child.on('error', () => finish(null));
  });
}

/* --------------------------------------------------------------------------
   HTTP
   -------------------------------------------------------------------------- */

/** Allow the configured Studio origin(s) plus localhost/LAN dev servers on any port. */
function allowedOriginFor(requestOrigin: string | undefined): string {
  const configured = (process.env.TARASKIT_STUDIO_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const fallback = configured[0] ?? ALLOWED_ORIGIN;
  if (!requestOrigin) return fallback;
  if (configured.includes('*') || configured.includes(requestOrigin)) return requestOrigin;
  try {
    const parsed = new URL(requestOrigin);
    const host = parsed.hostname;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    ) {
      return requestOrigin;
    }
  } catch {
    // ignore malformed origin
  }
  return fallback;
}

function corsHeaders(res?: ServerResponse): Record<string, string> {
  const origin = (res as (ServerResponse & { __corsOrigin?: string }) | undefined)?.__corsOrigin ?? ALLOWED_ORIGIN;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...corsHeaders(res),
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const server = createServer(async (req, res) => {
  (res as ServerResponse & { __corsOrigin?: string }).__corsOrigin = allowedOriginFor(
    typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
  );
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(res));
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        mode: opencodeAvailable ? 'opencode' : 'scripted',
        agent: COOP_AGENT,
        workspaceRoot: WORKSPACE_ROOT,
        projects: [...sessions.values()].map((session) => ({
          projectId: session.projectId,
          busy: session.busy,
          opencodeSessionId: session.opencodeSessionId,
          events: session.events.length,
        })),
      });
      return;
    }

    if (url.pathname === '/api/projects' && req.method === 'GET') {
      sendJson(res, 200, { projects: listWorkspaceProjects() });
      return;
    }

    if (url.pathname === '/api/projects' && req.method === 'POST') {
      const body = await readBody(req);
      const providedName = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : '';
      const rawDir =
        typeof body?.dir === 'string' && body.dir.trim()
          ? body.dir.trim()
          : typeof body?.workspaceDir === 'string' && body.workspaceDir.trim()
            ? body.workspaceDir.trim()
            : '';
      const customDir = rawDir
        ? resolve(rawDir.startsWith('~/') ? join(homedir(), rawDir.slice(2)) : rawDir)
        : '';
      if (customDir) {
        const contractFile = join(customDir, '.taraskit', 'project.json');
        if (existsSync(contractFile)) {
          sendJson(res, 409, { error: `Folder is already a TarasKit workspace: ${customDir}` });
          return;
        }
        if (existsSync(customDir)) {
          try {
            if (readdirSync(customDir).length > 0) {
              sendJson(res, 409, { error: `Workspace folder already exists and is not empty: ${customDir}` });
              return;
            }
          } catch {
            sendJson(res, 400, { error: `Cannot use workspace folder: ${customDir}` });
            return;
          }
        }
      }
      const requestedId =
        typeof body?.projectId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(body.projectId)
          ? body.projectId
          : '';
      if (customDir && requestedId) {
        const existingDir = readWorkspaceRegistry()[requestedId];
        if (existingDir && resolve(existingDir) !== customDir) {
          sendJson(res, 409, { error: `Project id "${requestedId}" is already registered at ${existingDir}` });
          return;
        }
      }
      const projectId =
        requestedId ||
        (customDir
          ? uniqueProjectId(slugFromDir(customDir), customDir)
          : `proj-${Date.now().toString(36)}-${randomUUID().slice(0, 4)}`);
      const name = providedName || projectId;
      if (customDir) {
        mkdirSync(customDir, { recursive: true });
        registerWorkspace(projectId, customDir);
      }
      const session = sessionFor(projectId);
      ensureWorkspace(session);
      const contract = body?.contract && typeof body.contract === 'object' ? body.contract : defaultContract(name);
      if (contract.app && typeof contract.app === 'object' && !body?.contract) contract.app.title = name;
      if (contract.brief && typeof contract.brief === 'object') {
        contract.brief.name = name;
        if (typeof body?.idea === 'string' && body.idea.trim()) contract.brief.idea = body.idea.trim().slice(0, 280);
        if (typeof body?.problem === 'string') contract.brief.problem = body.problem.trim().slice(0, 260);
        if (typeof body?.audience === 'string') contract.brief.audience = body.audience.trim().slice(0, 140);
      }
      writeContract(session, contract);
      sendJson(res, 200, {
        ok: true,
        projectId,
        title: name,
        workspaceDir: session.workspaceDir,
        contractFile: contractPath(session),
        mcpConfigPath: join(session.workspaceDir, '.mcp.json'),
        opencodeConfigPath: join(session.workspaceDir, 'opencode.jsonc'),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/workspaces/register') {
      const body = await readBody(req);
      const rawDir = typeof body?.dir === 'string' ? body.dir.trim() : '';
      if (!rawDir) {
        sendJson(res, 400, { error: 'Workspace folder path is required.' });
        return;
      }
      const dir = resolve(rawDir.startsWith('~/') ? join(homedir(), rawDir.slice(2)) : rawDir);
      const contractFile = [join(dir, '.taraskit', 'project.json'), join(dir, '.tessera', 'project.json')].find(
        (candidate) => existsSync(candidate),
      );
      if (!contractFile) {
        sendJson(res, 404, { error: `Not a TarasKit workspace (no .taraskit/project.json): ${dir}` });
        return;
      }
      migrateLegacyWorkspaceDir(dir);
      const activeContractFile = join(dir, '.taraskit', 'project.json');
      const registry = readWorkspaceRegistry();
      const existingEntry = Object.entries(registry).find(([, value]) => resolve(value) === dir);
      const requestedId =
        typeof body?.projectId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(body.projectId)
          ? body.projectId
          : '';
      let projectId = existingEntry?.[0] || requestedId || slugFromDir(dir);
      if (registry[projectId] && resolve(registry[projectId]) !== dir) {
        if (requestedId || existingEntry) {
          sendJson(res, 409, {
            error: `Project id "${projectId}" is already registered at ${registry[projectId]}`,
          });
          return;
        }
        projectId = uniqueProjectId(projectId, dir);
      }
      registerWorkspace(projectId, dir);
      const session = sessionFor(projectId);
      ensureWorkspace(session);
      let contract: unknown = null;
      try {
        contract = JSON.parse(readFileSync(existsSync(activeContractFile) ? activeContractFile : contractFile, 'utf8'));
      } catch {
        sendJson(res, 400, { error: `Invalid contract JSON in ${contractFile}` });
        return;
      }
      const title = String((contract as any)?.brief?.name || (contract as any)?.app?.title || projectId);
      sendJson(res, 200, { ok: true, projectId, title, workspaceDir: dir, contract });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/design/reference') {
      const body = await readBody(req);
      const target = String(body?.url ?? '').trim();
      let parsed: URL;
      try {
        parsed = new URL(/^https?:\/\//i.test(target) ? target : `https://${target}`);
      } catch {
        sendJson(res, 400, { error: 'invalid url' });
        return;
      }
      if (!/^https?:$/.test(parsed.protocol)) {
        sendJson(res, 400, { error: 'only http/https urls are supported' });
        return;
      }
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const response = await fetch(parsed.toString(), {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; TarasKitDesignReference/0.1)',
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        clearTimeout(timer);
        if (!response.ok) {
          sendJson(res, 200, { ok: false, error: `reference returned ${response.status}` });
          return;
        }
        const html = (await response.text()).slice(0, 400000);
        const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
        const titleMatch = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
        const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : undefined;
        const descMatch =
          html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']{1,240})["']/i) ??
          html.match(/<meta[^>]+content=["']([^"']{1,240})["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i);
        const themeMatch =
          html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{3,8})["']/i) ??
          html.match(/<meta[^>]+content=["'](#[0-9a-f]{3,8})["'][^>]+name=["']theme-color["']/i);
        const colorCounts = new Map<string, number>();
        for (const match of html.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
          const hex = `#${match[1].toLowerCase()}`;
          colorCounts.set(hex, (colorCounts.get(hex) ?? 0) + 1);
        }
        const colors = [...colorCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([hex]) => hex);
        const fonts = new Set<string>();
        for (const match of html.matchAll(/font-family\s*:\s*([^;}{"]+)/gi)) {
          const first = match[1].split(',')[0]?.replace(/["']/g, '').trim();
          if (first && first.length <= 40) fonts.add(first);
          if (fonts.size >= 6) break;
        }
        for (const match of html.matchAll(/fonts\.googleapis\.com\/css2?\?[^"'<>]*family=([^&"'<>]+)/gi)) {
          try {
            const family = decodeURIComponent(match[1].replace(/\+/g, ' ')).split(':')[0].trim();
            if (family && family.length <= 40) fonts.add(family);
          } catch {
            // ignore malformed font url
          }
        }
        const fontList = [...fonts].slice(0, 5);
        const lower = html.toLowerCase();
        const lum = (hex: string): number => {
          const clean = hex.replace('#', '');
          const [r, g, b] = [0, 2, 4].map((index) => {
            const channel = (parseInt(clean.slice(index, index + 2), 16) || 0) / 255;
            return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };

        // Shape language from border-radius declarations.
        const radiusDecls = [...html.matchAll(/border-radius\s*:\s*([^;}{]+)/gi)].map((match) => match[1]);
        const radiusNums = radiusDecls
          .flatMap((value) =>
            [...value.matchAll(/(\d+(?:\.\d+)?)(px|rem)/g)].map(
              (match) => Number(match[1]) * (match[2].toLowerCase() === 'rem' ? 16 : 1),
            ),
          )
          .filter((value) => value > 0 && value < 240);
        const avgRadius = radiusNums.length ? radiusNums.reduce((sum, value) => sum + value, 0) / radiusNums.length : 0;
        const radius =
          radiusDecls.some((value) => /999|50%|pill/i.test(value)) || avgRadius >= 14
            ? 'round'
            : avgRadius > 0 && avgRadius <= 6
              ? 'sharp'
              : 'soft';

        const serif =
          fontList.some((font) =>
            /georgia|times|garamond|baskerville|playfair|fraunces|lora|merriweather|cormorant|instrument|dm serif/i.test(font),
          ) || /font-family\s*:\s*(?!.*sans-serif)[^;}]*\bserif\b/i.test(html);
        const display = serif ? 'serif' : 'sans';

        // Density from padding/font-size signals.
        const padNums = [...html.matchAll(/padding(?:-[a-z]+)?\s*:\s*([^;}{]+)/gi)]
          .flatMap((match) =>
            [...match[1].matchAll(/(\d+(?:\.\d+)?)(px|rem)/g)].map(
              (value) => Number(value[1]) * (value[2].toLowerCase() === 'rem' ? 16 : 1),
            ),
          )
          .filter((value) => value > 0 && value < 200);
        const smallPad = padNums.filter((value) => value <= 12).length;
        const padRatio = padNums.length ? smallPad / padNums.length : 0;
        const fontSizes = [...html.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)(px|rem)/gi)]
          .map((match) => Number(match[1]) * (match[2].toLowerCase() === 'rem' ? 16 : 1))
          .filter((value) => value > 6 && value < 160);
        const avgFont = fontSizes.length ? fontSizes.reduce((sum, value) => sum + value, 0) / fontSizes.length : 16;
        const density = padRatio > 0.55 || avgFont <= 13 ? 'compact' : 'airy';

        // Layout rhythm signals.
        const gridCount = (lower.match(/display\s*:\s*grid/g) ?? []).length;
        const flexCount = (lower.match(/display\s*:\s*flex/g) ?? []).length;
        const centerCount = (lower.match(/text-align\s*:\s*center|justify-content\s*:\s*center/g) ?? []).length;
        const sticky = /position\s*:\s*sticky/.test(lower);
        const layoutTraits: string[] = [];
        layoutTraits.push(centerCount > 4 ? 'centred hero moments' : 'left-aligned hero');
        if (gridCount > 2) layoutTraits.push('card/grid sections');
        else if (flexCount > 8) layoutTraits.push('split flex layouts');
        if (sticky) layoutTraits.push('sticky navigation');
        const layoutText = layoutTraits.join(', ');
        let layoutGuess: 'split' | 'paper' | 'grid' | 'showcase' | 'poster' = 'split';
        if (gridCount > 2) layoutGuess = 'grid';
        if (centerCount > 5 && gridCount <= 2) layoutGuess = 'showcase';
        if (display === 'serif' && centerCount > 5) layoutGuess = 'poster';
        if (display === 'serif' && centerCount <= 5 && /line-height\s*:\s*1\.[6-9]/.test(lower)) layoutGuess = 'paper';

        // Surfaces + motion signals.
        const shadows = (lower.match(/box-shadow\s*:/g) ?? []).length;
        const borders = (lower.match(/border(?:-[a-z]+)?\s*:\s*[^;]*?(?:1px|0\.5px)/g) ?? []).length;
        const surfaces =
          shadows > 6 ? 'soft elevation and layered shadows' : borders > 8 ? 'hairline borders, flat surfaces' : 'flat, minimal surfaces';
        const transitions = (lower.match(/transition\s*:/g) ?? []).length;
        const animations = (lower.match(/@keyframes|animation\s*:/g) ?? []).length;
        const motion =
          animations > 2 ? 'lively motion and transitions' : transitions > 3 ? 'subtle transitions and hover feedback' : 'static, restrained';

        // Feel from copy + canvas tone.
        const description = descMatch ? descMatch[1].replace(/\s+/g, ' ').trim() : undefined;
        const copy = `${title ?? ''} ${description ?? ''}`.toLowerCase();
        const bgColor = colors.find((color) => lum(color) < 0.16 || lum(color) > 0.82) ?? colors[0] ?? '#f6f7f9';
        const dark = lum(bgColor) < 0.36;
        const feels: string[] = [];
        if (/develop|api|platform|infrastructure|code|cloud|data|security|payment|finance|bank|software/.test(copy)) feels.push('technical and precise');
        if (/design|creative|studio|portfolio|brand|art|editorial|magazine/.test(copy)) feels.push('editorial and craft-led');
        if (/shop|store|buy|market|food|delivery|travel|book|hotel|restaurant/.test(copy)) feels.push('warm and retail-friendly');
        if (/team|community|chat|social|connect|collab/.test(copy)) feels.push('social and approachable');
        if (!feels.length) feels.push(dark ? 'confident and premium' : 'clear and approachable');
        const feel = `${dark ? 'dark' : 'light'} canvas, ${feels.join(' + ')}`;
        const typography = `${display}${fontList.length ? ` · ${fontList.slice(0, 3).join(', ')}` : ''}${/letter-spacing\s*:\s*-/.test(lower) ? ' · tight tracking' : ''}`;
        const principles = [
          `borrow the ${density} ${layoutGuess} rhythm and ${radius} shape language`,
          `translate the ${display} display voice${fontList[0] ? ` (${fontList[0]})` : ''}, not the brand`,
          surfaces,
          motion,
        ];
        sendJson(res, 200, {
          ok: true,
          url: parsed.toString(),
          host,
          title,
          description,
          themeColor: themeMatch ? themeMatch[1].toLowerCase() : null,
          colors,
          fonts: fontList,
          layoutGuess,
          profile: {
            feel,
            typography,
            layout: layoutText,
            surfaces,
            motion,
            density,
            radius,
            display,
            principles,
          },
        });
      } catch (error) {
        sendJson(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error) });
      }
      return;
    }

    const match = url.pathname.match(/^\/api\/projects\/([^/]+)(?:\/(events|coop|reset|session|contract|models|code|pseudocode|mcp|history|tests|health|drift|deploy|run(?:\/tests)?|mode))?$/);
    if (!match) {
      sendJson(res, 404, { error: 'not found' });
      return;
    }

    const projectId = decodeURIComponent(match[1]);
    const action = match[2] ?? '';

    if (req.method === 'DELETE' && !action) {
      const existing = sessions.get(projectId);
      if (existing?.busy) {
        sendJson(res, 409, { error: 'project is busy' });
        return;
      }
      if (existing) await stopRunner(existing);
      const dir = existing?.workspaceDir ?? workspaceFor(projectId);
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      sessions.delete(projectId);
      unregisterWorkspace(projectId);
      sendJson(res, 200, { ok: true });
      return;
    }

    const session = sessionFor(projectId);

    if (req.method === 'GET' && action === 'session') {
      sendJson(res, 200, {
        projectId,
        busy: session.busy,
        opencodeSessionId: session.opencodeSessionId,
        agent: session.agent,
        mode: session.mode,
        model: session.model,
        metrics: session.metrics,
        events: session.events,
      });
      return;
    }

    if (req.method === 'GET' && action === 'mcp') {
      ensureWorkspace(session);
      const contractFile = contractPath(session);
      const config = {
        mcpServers: {
          taraskit: {
            command: 'node',
            args: [MCP_SERVER],
            env: { TARASKIT_PROJECT_FILE: contractFile },
          },
        },
      };
      sendJson(res, 200, {
        projectId,
        workspaceDir: session.workspaceDir,
        contractFile,
        mcpServer: MCP_SERVER,
        mcpConfigPath: join(session.workspaceDir, '.mcp.json'),
        opencodeConfigPath: join(session.workspaceDir, 'opencode.jsonc'),
        config,
      });
      return;
    }

    if (action === 'history' && req.method === 'GET') {
      sendJson(res, 200, { entries: readHistoryEntries(session) });
      return;
    }

    if (action === 'history' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body?.entry || typeof body.entry !== 'object') {
        sendJson(res, 400, { error: 'entry object is required' });
        return;
      }
      appendHistoryEntry(session, body.entry);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'tests' && req.method === 'GET') {
      sendJson(res, 200, { tests: readTests(session) });
      return;
    }

    if (action === 'tests' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body || typeof body !== 'object') {
        sendJson(res, 400, { error: 'test results object is required' });
        return;
      }
      const payload = {
        ranAt: typeof body.ranAt === 'number' ? body.ranAt : Date.now(),
        passed: Number(body.passed ?? 0),
        failed: Number(body.failed ?? 0),
        results: Array.isArray(body.results) ? body.results : [],
      };
      writeTests(session, payload);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'run/tests' && req.method === 'GET') {
      sendJson(res, 200, { run: readAppTestRun(session) });
      return;
    }

    if (action === 'run/tests' && req.method === 'POST') {
      const run = await runAppTests(session);
      sendJson(res, 200, { ok: true, run });
      return;
    }

    if (action === 'health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, health: await computeAppHealth(session) });
      return;
    }

    if (action === 'drift' && req.method === 'POST') {
      if (session.busy) {
        sendJson(res, 409, { error: 'project session is busy' });
        return;
      }
      const manifest = readCodeManifest(session);
      if (manifest.status !== 'ready') {
        sendJson(res, 400, { error: 'No aligned app code to accept as a baseline yet.' });
        return;
      }
      const snapshot = appSnapshot(session);
      const next: CodeManifest = {
        ...manifest,
        generatedAt: Date.now(),
        agent: 'accepted-drift',
        ...(snapshot.hash ? { appHash: snapshot.hash, baselineFiles: snapshot.files } : {}),
      };
      delete next.codeOnlyEdits;
      writeCodeManifest(session, next, { keepBaseline: true });
      emit(session, 'code', `Code drift accepted as the new baseline · ${manifest.files.length} files`, { code: next });
      sendJson(res, 200, { ok: true, manifest: next });
      return;
    }

    if (action === 'deploy' && req.method === 'GET') {
      sendJson(res, 200, { deploy: readDeployState(session) });
      return;
    }

    if (action === 'deploy' && req.method === 'POST') {
      const deploy = await runDeploy(session);
      sendJson(res, 200, { ok: deploy.status !== 'error', deploy });
      return;
    }

    if (action === 'deploy' && req.method === 'DELETE') {
      const deploy = await removeDeployment(session);
      sendJson(res, 200, { ok: deploy.status !== 'error', deploy });
      return;
    }

    if (action === 'run' && req.method === 'GET') {
      sendJson(res, 200, { run: runnerStateOf(session) });
      return;
    }

    if (action === 'run' && req.method === 'POST') {
      const body = await readBody(req);
      const verb = String(body?.action ?? 'start');
      let state: RunnerState;
      if (verb === 'stop') state = await stopRunner(session);
      else if (verb === 'restart') {
        await stopRunner(session);
        state = await startRunner(session);
      } else state = await startRunner(session);
      sendJson(res, 200, { ok: true, run: state });
      return;
    }

    if (req.method === 'GET' && action === 'code') {
      const manifest = readCodeManifest(session);
      const contract = readContract(session);
      const dir = codeDirPath(session);
      const files =
        manifest.status === 'ready' || manifest.status === 'generating'
          ? listAppFiles(dir).map((file) => {
              let content: string | undefined;
              try {
                const text = readFileSync(join(dir, file.path), 'utf8');
                if (!text.includes('\0')) content = text.length > 120000 ? `${text.slice(0, 120000)}\n…` : text;
              } catch {
                // skip unreadable file
              }
              return { ...file, ...(content !== undefined ? { content } : {}) };
            })
          : [];
      const aligned = readAlignedContract(session);
      const changes = aligned && contract ? summarizeContractChanges(aligned, contract) : null;
      sendJson(res, 200, {
        manifest,
        contractHash: contract ? contractFingerprint(contract) : null,
        files,
        changes,
      });
      return;
    }

    if (req.method === 'POST' && action === 'code') {
      const body = await readBody(req);
      if (session.mode === 'plan') {
        sendJson(res, 409, { error: 'Plan mode is read-only — switch to build mode (/build) to update app code.' });
        return;
      }
      if (session.busy) {
        sendJson(res, 409, { error: 'project session is busy' });
        return;
      }
      const codeLock = acquireWriteLock(session, 'taraskit-builder', 'code');
      if (!codeLock.ok) {
        sendJson(res, 409, { error: codeLock.message, lock: codeLock.lock });
        return;
      }
      session.busy = true;
      const instruction = typeof body?.instruction === 'string' ? body.instruction.trim().slice(0, 2000) : '';
      emit(session, 'input', instruction ? `Update app code: ${instruction}` : 'Update app code');
      void (async () => {
        try {
          await runCodegen(session, body?.contract, instruction || undefined);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const manifest: CodeManifest = { status: 'error', generatedAt: Date.now(), files: [], message };
          writeCodeManifest(session, manifest);
          emit(session, 'code', message, { code: manifest });
        } finally {
          releaseWriteLock(session);
          session.busy = false;
        }
      })();
      sendJson(res, 202, { ok: true, projectId });
      return;
    }

    if (req.method === 'GET' && action === 'pseudocode') {
      sendJson(res, 200, { files: readPseudocode(session) });
      return;
    }

    if (req.method === 'POST' && action === 'pseudocode') {
      const body = await readBody(req);
      if (opencodeAvailable) ensureWorkspace(session);
      const file = String(body?.file ?? '').trim();
      if (!file || file.includes('..') || file.startsWith('/')) {
        sendJson(res, 400, { error: 'file path is required (relative to app/)' });
        return;
      }
      let content = typeof body?.content === 'string' ? body.content : '';
      if (!content) {
        try {
          const full = join(codeDirPath(session), file);
          if (existsSync(full)) content = readFileSync(full, 'utf8');
        } catch {
          // fall through to content check
        }
      }
      if (!content) {
        sendJson(res, 400, { error: 'file content is required' });
        return;
      }
      let engine: PseudocodeEntry['engine'] = 'scripted';
      let text = '';
      if (opencodeAvailable) {
        const ai = await pseudocodeFromAi(session, file, content);
        if (ai) {
          text = ai;
          engine = 'ai';
        }
      }
      if (!text) text = pseudocodeFromCode(file, content);
      const entry: PseudocodeEntry = { text, sourceHash: hashSource(content), generatedAt: Date.now(), engine };
      const map = readPseudocode(session);
      map[file] = entry;
      writePseudocode(session, map);
      sendJson(res, 200, { ok: true, entry });
      return;
    }

    if (req.method === 'GET' && action === 'models') {
      const models = listOpencodeModels();
      const current =
        session.model ??
        (session.metrics.provider && session.metrics.model ? `${session.metrics.provider}/${session.metrics.model}` : null);
      sendJson(res, 200, { models, current });
      return;
    }

    if (req.method === 'GET' && action === 'contract') {
      const contract = readContract(session);
      if (!contract) {
        res.writeHead(204, { 'Cache-Control': 'no-store', ...corsHeaders(res) });
        res.end();
        return;
      }
      sendJson(res, 200, contract);
      return;
    }

    if (req.method === 'PUT' && action === 'contract') {
      const body = await readBody(req);
      const contract = body?.contract ?? body;
      if (!contract || typeof contract !== 'object') {
        sendJson(res, 400, { error: 'contract object is required' });
        return;
      }
      if (session.busy) {
        sendJson(res, 409, { error: 'Workspace is busy — an agent is editing; blueprint sync paused.' });
        return;
      }
      const activeLock = readWriteLock(session);
      if (activeLock) {
        sendJson(res, 409, { error: `Workspace is busy — ${activeLock.owner} is editing; blueprint sync paused.` });
        return;
      }
      writeContract(session, contract);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && action === 'events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        ...corsHeaders(res),
      });
      res.write(`data: ${JSON.stringify({ id: 'connected', kind: 'info', text: 'connected', time: Date.now() })}\n\n`);
      session.subscribers.add(res);
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          // closed
        }
      }, 15000);
      req.on('close', () => {
        clearInterval(ping);
        session.subscribers.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && action === 'reset') {
      session.events = [];
      session.opencodeSessionId = null;
      session.metrics = freshMetrics(session.agent);
      session.metrics.mode = session.mode;
      persistSession(session);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && action === 'mode') {
      const body = await readBody(req);
      const mode: CoopMode | null = body?.mode === 'plan' ? 'plan' : body?.mode === 'build' ? 'build' : null;
      if (!mode) {
        sendJson(res, 400, { error: 'mode must be "build" or "plan"' });
        return;
      }
      applySessionMode(session, mode);
      emit(
        session,
        'info',
        mode === 'plan'
          ? 'Plan mode — read-only analysis and proposals. Nothing is changed; /build to apply.'
          : 'Build mode — changes apply to the blueprint and app code.',
      );
      sendJson(res, 200, { ok: true, mode });
      return;
    }

    if (req.method === 'POST' && action === 'coop') {
      const body = await readBody(req);
      const command = String(body?.command ?? '').trim();
      if (!command) {
        sendJson(res, 400, { error: 'command is required' });
        return;
      }
      if (session.busy) {
        sendJson(res, 409, { error: 'project session is busy' });
        return;
      }
      const requestedMode: CoopMode | null =
        body?.mode === 'plan' ? 'plan' : body?.mode === 'build' ? 'build' : null;
      if (requestedMode && requestedMode !== session.mode) applySessionMode(session, requestedMode);
      if (session.mode === 'plan') {
        const blocked = command.match(/^\/(code|scaffold|init|commit)\b/i);
        if (blocked) {
          emit(session, 'input', command);
          emit(
            session,
            'error',
            `Plan mode is read-only — /${blocked[1].toLowerCase()} is blocked. Switch to /build to apply changes.`,
          );
          sendJson(res, 202, { ok: true, projectId });
          return;
        }
      }
      const coopLock = acquireWriteLock(session, COOP_AGENT, 'coop');
      if (!coopLock.ok) {
        sendJson(res, 409, { error: coopLock.message, lock: coopLock.lock });
        return;
      }
      if (body?.contract && typeof body.contract === 'object') writeContract(session, body.contract);
      session.busy = true;
      emit(session, 'input', command);
      void (async () => {
        try {
          if (command.startsWith('/') && (await handleSlashCommand(session, command))) {
            // handled locally by the orchestrator
          } else if (opencodeAvailable) {
            await runOpencode(session, command, typeof body?.context === 'string' ? body.context : undefined);
          } else {
            await runScripted(session, command);
          }
        } catch (error) {
          emit(session, 'error', error instanceof Error ? error.message : String(error));
        } finally {
          releaseWriteLock(session);
          session.busy = false;
        }
      })();
      sendJson(res, 202, { ok: true, projectId });
      return;
    }

    sendJson(res, 404, { error: 'not found' });
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : 'internal error' });
  }
});

setInterval(pollWorkspaceChanges, WATCH_INTERVAL_MS);

function stopAllRunners() {
  for (const session of sessions.values()) {
    const child = session.runner?.child;
    if (child && child.exitCode === null) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    killActiveAgent(session);
    releaseWriteLock(session);
  }
}

process.on('exit', stopAllRunners);
const gracefulShutdown = () => {
  stopAllRunners();
  setTimeout(() => process.exit(0), 400).unref();
};
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

server.listen(PORT, HOST, () => {
  const mode = opencodeAvailable ? `opencode (${COOP_AGENT})` : 'scripted';
  console.log(`TarasKit orchestrator listening on http://${HOST}:${PORT} · mode=${mode} · workspaces=${WORKSPACE_ROOT}`);
});
