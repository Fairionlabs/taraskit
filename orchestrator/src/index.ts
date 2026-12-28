import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

/**
 * Tessera local orchestrator (Phase 1).
 *
 * - One session + workspace per project id (multi-project: switching never drops work).
 * - Runs the local `opencode run --agent tessera-coop` per command in the project's
 *   workspace (contract file + opencode.jsonc + .opencode agents/skill).
 * - Handles OpenCode slash commands (/models, /agents, /status, /new, /btw, …) and
 *   streams Co-op events + metrics over SSE; returns the updated contract when changed.
 * - Falls back to a deterministic scripted mode when OpenCode is unavailable.
 */

const PORT = Number(process.env.TESSERA_ORCHESTRATOR_PORT ?? 4317);
const HOST = process.env.TESSERA_ORCHESTRATOR_HOST ?? '127.0.0.1';
const ALLOWED_ORIGIN = process.env.TESSERA_STUDIO_ORIGIN ?? 'http://localhost:5173';
const COOP_AGENT = process.env.TESSERA_AGENT ?? 'tessera-coop';
const DEFAULT_MODEL = process.env.TESSERA_MODEL ?? '';
const OPENCODE_BIN = process.env.OPENCODE_BIN ?? 'opencode';
const FORCE_SCRIPTED = process.env.TESSERA_OPENCODE === 'off';
const RUN_TIMEOUT_MS = Number(process.env.TESSERA_RUN_TIMEOUT_MS ?? 240000);

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKSPACE_ROOT = process.env.TESSERA_WORKSPACE_ROOT ?? join(homedir(), '.tessera', 'projects');
const MCP_SERVER = join(REPO_ROOT, 'tessera-mcp', 'dist', 'server.js');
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

type CoopEventKind = 'input' | 'thinking' | 'output' | 'success' | 'error' | 'info' | 'contract' | 'metrics';

interface CoopEvent {
  id: string;
  kind: CoopEventKind;
  text: string;
  time: number;
  contract?: unknown;
  metrics?: SessionMetrics;
}

interface SessionMetrics {
  model: string | null;
  provider: string | null;
  agent: string;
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
  metrics: SessionMetrics;
  busy: boolean;
  events: CoopEvent[];
  subscribers: Set<ServerResponse>;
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

function workspaceFor(projectId: string): string {
  return join(WORKSPACE_ROOT, safeProjectId(projectId));
}

function sessionFile(session: ProjectSession): string {
  return join(session.workspaceDir, '.tessera', 'coop-session.json');
}

function persistSession(session: ProjectSession) {
  try {
    mkdirSync(join(session.workspaceDir, '.tessera'), { recursive: true });
    writeFileSync(
      sessionFile(session),
      `${JSON.stringify(
        {
          opencodeSessionId: session.opencodeSessionId,
          agent: session.agent,
          model: session.model,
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
    session = {
      projectId,
      workspaceDir,
      opencodeSessionId: null,
      agent: COOP_AGENT,
      model: DEFAULT_MODEL || null,
      metrics: freshMetrics(COOP_AGENT),
      busy: false,
      events: [],
      subscribers: new Set(),
    };
    try {
      const file = join(workspaceDir, '.tessera', 'coop-session.json');
      if (existsSync(file)) {
        const stored = JSON.parse(readFileSync(file, 'utf8')) as {
          opencodeSessionId?: string | null;
          agent?: string;
          model?: string | null;
          metrics?: Partial<SessionMetrics>;
          events?: CoopEvent[];
        };
        if (typeof stored.opencodeSessionId === 'string') session.opencodeSessionId = stored.opencodeSessionId;
        if (typeof stored.agent === 'string' && stored.agent) session.agent = stored.agent;
        if (typeof stored.model === 'string' && stored.model) session.model = stored.model;
        if (stored.metrics && typeof stored.metrics === 'object') {
          session.metrics = { ...freshMetrics(session.agent), ...stored.metrics, agent: session.agent };
        }
        if (Array.isArray(stored.events)) session.events = stored.events;
      }
    } catch {
      // ignore corrupt session files
    }
    sessions.set(projectId, session);
  }
  return session;
}

function emit(session: ProjectSession, kind: CoopEventKind, text: string, extra?: { contract?: unknown; metrics?: SessionMetrics }) {
  const event: CoopEvent = {
    id: randomUUID(),
    kind,
    text,
    time: Date.now(),
    ...(extra?.contract !== undefined ? { contract: extra.contract } : {}),
    ...(extra?.metrics !== undefined ? { metrics: extra.metrics } : {}),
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

const wait = (ms: number) => new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms));

/* --------------------------------------------------------------------------
   Workspace: contract + generated opencode.jsonc + .opencode symlink
   -------------------------------------------------------------------------- */

function ensureWorkspace(session: ProjectSession) {
  const dir = session.workspaceDir;
  mkdirSync(join(dir, '.tessera'), { recursive: true });
  const link = join(dir, '.opencode');
  if (!existsSync(link)) {
    try {
      symlinkSync(join(REPO_ROOT, '.opencode'), link, 'dir');
    } catch {
      // symlink may fail on some filesystems; agents can still be provided globally
    }
  }
  const configPath = join(dir, 'opencode.jsonc');
  const config = {
    $schema: 'https://opencode.ai/config.json',
    mcp: {
      servers: {
        tessera: {
          type: 'local',
          command: ['node', MCP_SERVER],
          cwd: '.',
          environment: { TESSERA_PROJECT_FILE: join(dir, '.tessera', 'project.json') },
        },
      },
    },
  };
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

function contractPath(session: ProjectSession): string {
  return join(session.workspaceDir, '.tessera', 'project.json');
}

function writeContract(session: ProjectSession, contract: unknown) {
  ensureWorkspace(session);
  writeFileSync(contractPath(session), `${JSON.stringify(contract, null, 2)}\n`);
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
          'Tessera: /add /move /role /port /unport /remove /blocks /validate /context /commit',
          'Session: /new /sessions /status /models [provider/model] /agents [name] /btw <question> /init',
          'Inspect: /mcps /skills /compact',
          'Window: /clear /copy /export /exit',
          'TUI-only (use the OpenCode TUI): /themes /settings /connect /update /restart /pair /reload /highlights /debug /diff /usage /stats /plugins /variants /timeline /fork /rename /open /worktrees /cd /undo /redo /share',
        ].join('\n'),
      );
      done();
      return true;
    }
    case 'new':
    case 'clear': {
      session.opencodeSessionId = null;
      session.metrics = freshMetrics(session.agent);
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
        output([`current: ${current}`, ...models.slice(0, 40), models.length > 40 ? `… ${models.length - 40} more` : ''].filter(Boolean).join('\n'));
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
      try {
        ensureWorkspace(session);
        const contract = readContract(session) as any;
        const title = contract?.app?.title ?? session.projectId;
        const lines = [
          `# ${title} — Tessera workspace`,
          '',
          `Project: ${session.projectId}`,
          `Contract: .tessera/project.json (schemaVersion ${contract?.schemaVersion ?? '0.1.0'})`,
          '',
          'Use the tessera MCP tools to read and change the contract: get_project, get_spec, update_app,',
          'list_blocks, add_block, update_block, add_modifier, remove_block, validate, compile, run_tests, commit_snapshot.',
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
}

async function runOpencode(session: ProjectSession, command: string, context?: string, options: RunOptions = {}): Promise<void> {
  ensureWorkspace(session);
  const message = context ? `${context}\n\n${command}` : command;
  const agent = options.agent ?? session.agent;
  const model = options.model === undefined ? session.model : options.model;
  const args = ['run', '--agent', agent, '--format', 'json', '--auto', '--thinking'];
  if (model) args.push('--model', model);
  if (session.opencodeSessionId && options.adoptSession !== false) args.push('--session', session.opencodeSessionId);
  args.push(message);

  const before = JSON.stringify(readContract(session) ?? null);
  const child = spawn(OPENCODE_BIN, args, {
    cwd: session.workspaceDir,
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const stderrLines: string[] = [];
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
  }, RUN_TIMEOUT_MS);

  const metrics = options.sideQuestion ? null : session.metrics;
  if (metrics) metrics.agent = agent;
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
    child.on('close', () => resolvePromise());
    child.on('error', (error) => {
      stderrLines.push(error.message);
      resolvePromise();
    });
  });
  clearTimeout(timer);
  rl.close();
  errRl.close();

  if (timedOut) {
    emit(session, 'error', `OpenCode run timed out after ${Math.round(RUN_TIMEOUT_MS / 1000)}s`);
    return;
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
  if (after && JSON.stringify(after) !== before && !options.sideQuestion) {
    emit(session, 'contract', 'Project contract updated', { contract: after });
  }
  if (stderrLines.length && !after && !options.sideQuestion) {
    emit(session, 'error', stderrLines.slice(-3).join(' · '));
    return;
  }
  if (!options.sideQuestion) emit(session, 'success', 'Applied to the project');
}

/* --------------------------------------------------------------------------
   HTTP
   -------------------------------------------------------------------------- */

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...corsHeaders() });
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
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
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

    const match = url.pathname.match(/^\/api\/projects\/([^/]+)(?:\/(events|coop|reset|session|contract))?$/);
    if (!match) {
      sendJson(res, 404, { error: 'not found' });
      return;
    }

    const projectId = decodeURIComponent(match[1]);
    const action = match[2] ?? '';
    const session = sessionFor(projectId);

    if (req.method === 'GET' && action === 'session') {
      sendJson(res, 200, {
        projectId,
        busy: session.busy,
        opencodeSessionId: session.opencodeSessionId,
        agent: session.agent,
        model: session.model,
        metrics: session.metrics,
        events: session.events,
      });
      return;
    }

    if (req.method === 'GET' && action === 'contract') {
      const contract = readContract(session);
      if (!contract) sendJson(res, 404, { error: 'no contract yet' });
      else sendJson(res, 200, contract);
      return;
    }

    if (req.method === 'PUT' && action === 'contract') {
      const body = await readBody(req);
      const contract = body?.contract ?? body;
      if (!contract || typeof contract !== 'object') {
        sendJson(res, 400, { error: 'contract object is required' });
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
        ...corsHeaders(),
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
      persistSession(session);
      sendJson(res, 200, { ok: true });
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

server.listen(PORT, HOST, () => {
  const mode = opencodeAvailable ? `opencode (${COOP_AGENT})` : 'scripted';
  console.log(`Tessera orchestrator listening on http://${HOST}:${PORT} · mode=${mode} · workspaces=${WORKSPACE_ROOT}`);
});
