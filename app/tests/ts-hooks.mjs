// Test helper: lets `node --test` import the deterministic TypeScript engines
// in src/lib directly (strip types + resolve extensionless relative imports).
// Uses Node's module hooks (registerHooks when available, else async register) — zero deps.
import * as nodeModule from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let registered = false;

function findTsCandidate(specifier, parentURL) {
  if (
    !(specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/')) ||
    !parentURL ||
    !parentURL.startsWith('file:')
  ) {
    return null;
  }
  const base = dirname(fileURLToPath(parentURL));
  const target = resolve(base, specifier);
  const candidates = [target, `${target}.ts`, `${target}.tsx`, resolve(target, 'index.ts')];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return pathToFileURL(candidate).href;
  }
  return null;
}

export function registerTsHooks() {
  if (registered) return true;
  const { registerHooks, register, stripTypeScriptTypes } = nodeModule;
  if (typeof stripTypeScriptTypes !== 'function') {
    throw new Error('These tests need Node 22.13+ (module.stripTypeScriptTypes).');
  }
  if (typeof registerHooks === 'function') {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        const found = findTsCandidate(specifier, context.parentURL);
        if (found) return { url: found, shortCircuit: true };
        return nextResolve(specifier, context);
      },
      load(url, context, nextLoad) {
        if (url.startsWith('file:') && url.endsWith('.ts')) {
          const source = readFileSync(fileURLToPath(url), 'utf8');
          return { format: 'module', source: stripTypeScriptTypes(source, { mode: 'strip' }), shortCircuit: true };
        }
        return nextLoad(url, context);
      },
    });
    registered = true;
    return true;
  }
  if (typeof register === 'function') {
    register('./ts-loader-hooks.mjs', import.meta.url);
    registered = true;
    return true;
  }
  throw new Error('These tests need Node 22+ module hooks (registerHooks or register).');
}
