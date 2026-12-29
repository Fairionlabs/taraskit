#!/usr/bin/env node
/**
 * Local TarasKit app runner (Node harness).
 *
 * Runs the generated app as a real local server:
 *   - imports the generated Worker (default export { fetch, scheduled, queue })
 *   - serves the generated frontend folder as static files
 *   - proxies /api/* to the Worker's real fetch(request, env)
 *   - provides local D1 via the generated local-d1.js adapter (node:sqlite)
 *   - lightweight in-memory KV / R2 / Queues bindings for local runs
 *
 * Usage (spawned by the orchestrator):
 *   node runner.mjs --app-dir <app> --port <port> --worker <path> [--frontend <dir>]
 *     [--schema <path>] [--local-d1 <path>] [--env-keys KEY1,KEY2]
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Back-compat: accept legacy TESSERA_* env names for one release.
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('TESSERA_') && value !== undefined) {
    const next = `TARASKIT_${key.slice('TESSERA_'.length)}`;
    if (process.env[next] === undefined) process.env[next] = value;
  }
}

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] !== undefined ? process.argv[index + 1] : fallback;
}

const appDir = resolve(arg('app-dir', process.cwd()));
const port = Number(arg('port', '0'));
const workerPath = resolve(appDir, arg('worker'));
const frontendArg = arg('frontend', '');
const frontendDir = frontendArg ? resolve(appDir, frontendArg) : '';
const schemaArg = arg('schema', '');
const schemaPath = schemaArg ? resolve(appDir, schemaArg) : '';
const localD1Arg = arg('local-d1', '');
const localD1Path = localD1Arg ? resolve(appDir, localD1Arg) : '';
const envKeys = arg('env-keys', '')
  .split(',')
  .map((key) => key.trim())
  .filter(Boolean);

if (!port) {
  console.error('[runner] --port is required');
  process.exit(2);
}
if (!existsSync(workerPath)) {
  console.error(`[runner] worker entry not found: ${workerPath}`);
  process.exit(2);
}

const log = (stream, ...parts) => {
  const sink = stream === 'stderr' ? console.error : console.log;
  sink(...parts);
};

const workerModule = await import(pathToFileURL(workerPath).href);
const worker = workerModule.default ?? workerModule;

let db = null;
if (localD1Path && existsSync(localD1Path)) {
  try {
    const localModule = await import(pathToFileURL(localD1Path).href);
    if (typeof localModule.createLocalD1 === 'function') {
      db = localModule.createLocalD1({
        ...(schemaPath && existsSync(schemaPath) ? { schemaPath } : {}),
      });
      log('stdout', `[runner] local D1 ready${schemaPath ? ` · schema ${schemaPath}` : ''}`);
    }
  } catch (error) {
    log('stderr', `[runner] local D1 failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  }
}

/* ---------------- in-memory Cloudflare binding shims ---------------- */
const kvStore = new Map();
const r2Store = new Map();
const queueMessages = [];

const env = {
  ...Object.fromEntries(envKeys.map((key) => [key, process.env[key] ?? ''])),
  WORKER_ENV: process.env.WORKER_ENV || 'local',
  PUBLIC_API_URL: process.env.PUBLIC_API_URL || '',
  ...(db ? { DB: db } : {}),
  CACHE: {
    async get(key) {
      return kvStore.has(key) ? kvStore.get(key) : null;
    },
    async put(key, value) {
      kvStore.set(key, String(value));
    },
    async delete(key) {
      kvStore.delete(key);
    },
    async list() {
      return { keys: [...kvStore.keys()].map((name) => ({ name })), list_complete: true };
    },
  },
  ARCHIVE: {
    async put(key, value) {
      r2Store.set(key, value);
      return { key };
    },
    async get(key) {
      const value = r2Store.get(key);
      if (value === undefined) return null;
      return { body: value, async text() { return String(value); }, async arrayBuffer() { return new TextEncoder().encode(String(value)).buffer; } };
    },
    async delete(key) {
      r2Store.delete(key);
    },
    async list() {
      return { objects: [...r2Store.keys()].map((key) => ({ key })), truncated: false };
    },
  },
  JOBS: {
    async send(body) {
      queueMessages.push(body);
      if (typeof worker.queue === 'function') {
        try {
          await worker.queue(
            {
              queue: 'local-jobs',
              messages: [
                {
                  body,
                  ack() {},
                  retry() {},
                },
              ],
            },
            env,
            { waitUntil() {} },
          );
        } catch (error) {
          log('stderr', `[runner] queue handler error: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      return { queued: true };
    },
  },
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, pathname) {
  if (!frontendDir || !existsSync(frontendDir)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No frontend folder found for this app.');
    return true;
  }
  let relative = decodeURIComponent(pathname);
  if (relative === '/' || relative === '') relative = '/index.html';
  let target = normalize(join(frontendDir, relative));
  const root = normalize(frontendDir + sep);
  if (target !== normalize(frontendDir) && !target.startsWith(root)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return true;
  }
  if (!existsSync(target) || !statSync(target).isFile()) {
    // SPA fallback for extension-less paths
    if (!extname(relative)) {
      target = join(frontendDir, 'index.html');
      if (!existsSync(target)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return true;
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return true;
    }
  }
  const body = readFileSync(target);
  res.writeHead(200, {
    'Content-Type': MIME[extname(target).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}

async function proxyToWorker(req, res, url) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const hasBody = !['GET', 'HEAD'].includes(req.method ?? 'GET') && chunks.length > 0;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((entry) => headers.append(key, entry));
    else headers.set(key, value);
  }
  const request = new Request(`http://127.0.0.1:${port}${url.pathname}${url.search}`, {
    method: req.method,
    headers,
    ...(hasBody ? { body: Buffer.concat(chunks) } : {}),
  });
  let response;
  try {
    response = await worker.fetch(request, env, { waitUntil() {} });
  } catch (error) {
    log('stderr', `[runner] worker error on ${req.method} ${url.pathname}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    const payload = JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(payload);
    return;
  }
  if (!(response instanceof Response)) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Worker fetch did not return a Response' }));
    return;
  }
  const body = Buffer.from(await response.arrayBuffer());
  const outHeaders = {};
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    outHeaders[key] = value;
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length) outHeaders['set-cookie'] = cookies;
  res.writeHead(response.status, outHeaders);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  const method = req.method ?? 'GET';

  if (url.pathname === '/__taraskit/health') {
    const payload = JSON.stringify({
      ok: true,
      mode: 'node',
      appDir,
      worker: workerPath,
      frontend: frontendDir || null,
      db: Boolean(db),
      uptime: Math.round(process.uptime()),
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(payload);
    return;
  }

  if (url.pathname === '/__taraskit/trigger-scheduled' && method === 'POST') {
    try {
      const result = typeof worker.scheduled === 'function'
        ? await worker.scheduled({ scheduledTime: Date.now(), cron: 'manual' }, env, { waitUntil() {} })
        : { ok: false, error: 'Worker has no scheduled handler' };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, result }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    }
    return;
  }

  try {
    if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
      await proxyToWorker(req, res, url);
    } else if (method === 'GET' || method === 'HEAD') {
      serveStatic(req, res, url.pathname);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  } catch (error) {
    log('stderr', `[runner] request error: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
  } finally {
    log('stdout', `[runner] ${method} ${url.pathname} → ${res.statusCode} (${Date.now() - started}ms)`);
  }
});

server.listen(port, '127.0.0.1', () => {
  log('stdout', `[runner] listening on http://127.0.0.1:${port} · worker=${workerPath}${frontendDir ? ` · frontend=${frontendDir}` : ''}`);
});

const shutdown = () => {
  try {
    server.close(() => process.exit(0));
  } catch {
    process.exit(0);
  }
  setTimeout(() => process.exit(0), 1200).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('uncaughtException', (error) => {
  log('stderr', `[runner] uncaught: ${error.stack ?? error.message}`);
});
process.on('unhandledRejection', (error) => {
  log('stderr', `[runner] unhandled: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
});
