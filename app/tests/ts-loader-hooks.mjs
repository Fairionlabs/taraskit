// Async module loader hooks (used when module.registerHooks is unavailable).
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/')) &&
    context.parentURL &&
    context.parentURL.startsWith('file:')
  ) {
    const base = dirname(fileURLToPath(context.parentURL));
    const target = resolve(base, specifier);
    const candidates = [target, `${target}.ts`, `${target}.tsx`, resolve(target, 'index.ts')];
    for (const candidate of candidates) {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.endsWith('.ts')) {
    const stripTypeScriptTypes = nodeModule.stripTypeScriptTypes;
    if (typeof stripTypeScriptTypes !== 'function') {
      throw new Error('stripTypeScriptTypes is not available in this Node version (needs Node 22.13+).');
    }
    const source = readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'module', source: stripTypeScriptTypes(source, { mode: 'strip' }), shortCircuit: true };
  }
  return nextLoad(url, context);
}
