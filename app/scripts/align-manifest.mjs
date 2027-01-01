#!/usr/bin/env node
/**
 * Align an adopted workspace's code manifest to its current blueprint without
 * running the builder (no app/ files are changed).
 *
 * Usage:
 *   npm run align -- <workspaceDir>
 *   node --experimental-strip-types scripts/align-manifest.mjs <workspaceDir>
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { contractFingerprint } from '../src/lib/code.ts';

const ws = resolve(process.argv[2] ?? process.cwd());
const contractPath = join(ws, '.taraskit', 'project.json');
const appDir = join(ws, 'app');

if (!existsSync(contractPath)) {
  console.error(`No contract at ${contractPath}`);
  process.exit(1);
}
if (!existsSync(appDir)) {
  console.error(`No app/ folder at ${appDir}`);
  process.exit(1);
}

const contract = JSON.parse(readFileSync(contractPath, 'utf8'));

function listAppFiles(root, base = root, out = []) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name.startsWith('.') ||
      entry.name === 'code-map.json'
    ) {
      continue;
    }
    if (entry.isDirectory() && entry.name === 'dist') continue;
    const full = join(root, entry.name);
    if (entry.isDirectory()) listAppFiles(full, base, out);
    else if (entry.isFile()) {
      out.push({ path: full.slice(base.length + 1).split('\\').join('/'), size: statSync(full).size });
    }
    if (out.length >= 2000) break;
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const files = listAppFiles(appDir);
const validFiles = new Set(files.map((file) => file.path));
const codeMapPath = join(appDir, 'code-map.json');
let blockMap;
if (existsSync(codeMapPath)) {
  const raw = JSON.parse(readFileSync(codeMapPath, 'utf8'));
  const source = raw && typeof raw === 'object' && raw.blocks && typeof raw.blocks === 'object' ? raw.blocks : raw;
  blockMap = {};
  for (const [blockId, entries] of Object.entries(source ?? {})) {
    if (!Array.isArray(entries)) continue;
    const locations = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const file = String(entry.file ?? '').replace(/^\.?\/?app\//, '').replace(/^\.\//, '');
      const start = Math.max(1, Math.round(Number(entry.start ?? entry.line ?? 1)) || 1);
      const end = Math.max(start, Math.round(Number(entry.end ?? start)) || start);
      if (!file || !validFiles.has(file)) continue;
      locations.push({ file, start, end, ...(typeof entry.symbol === 'string' ? { symbol: entry.symbol.slice(0, 80) } : {}) });
    }
    if (locations.length) blockMap[blockId] = locations;
  }
}

const PROJECT_LEVEL = new Set([
  'README.md',
  'code-map.json',
  'package.json',
  'package-lock.json',
  'wrangler.jsonc',
  'wrangler.toml',
  'tsconfig.json',
  '.gitignore',
]);
const mapped = new Set(Object.values(blockMap ?? {}).flat().map((location) => location.file));
const orphanFiles = files
  .map((file) => file.path)
  .filter(
    (path) =>
      !mapped.has(path) &&
      !PROJECT_LEVEL.has(path) &&
      !path.endsWith('/package.json') &&
      !path.endsWith('/wrangler.jsonc'),
  );

// Same content fingerprint as the orchestrator's appSnapshot (FNV-1a over path:content).
function appSnapshot() {
  if (!files.length) return { hash: '', files: {} };
  let hash = 0x811c9dc5;
  const map = {};
  for (const file of files) {
    const content = readFileSync(join(appDir, file.path), 'utf8');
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

const snapshot = appSnapshot();
const hash = contractFingerprint(contract);
const manifest = {
  status: 'ready',
  generatedAt: Date.now(),
  contractHash: hash,
  ...(contract.design?.designId ? { designId: contract.design.designId } : {}),
  agent: 'adopted',
  files,
  ...(blockMap ? { blockMap } : {}),
  ...(orphanFiles.length ? { orphanFiles } : {}),
  ...(snapshot.hash ? { appHash: snapshot.hash, baselineFiles: snapshot.files } : {}),
};
writeFileSync(join(ws, '.taraskit', 'code.json'), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(join(ws, '.taraskit', 'aligned-contract.json'), `${JSON.stringify(contract, null, 2)}\n`);
console.log(`Aligned ${ws}`);
console.log(`contractHash ${hash} · ${files.length} files · ${orphanFiles.length} orphans`);
