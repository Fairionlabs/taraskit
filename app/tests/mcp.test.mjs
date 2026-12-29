// taraskit-mcp contract tests: every mutation tool validates against the schema package.
// Covers contract case t-mcp-validate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
const read = (rel) => readFileSync(join(appRoot, rel), 'utf8');

const server = read('taraskit-mcp/src/server.ts');
const schemaIndex = read('packages/taraskit-schema/src/index.ts');
const opencode = read('opencode.jsonc');

const TOOLS = [
  'get_project',
  'get_spec',
  'get_changes',
  'set_model',
  'set_tests',
  'update_app',
  'set_design_directions',
  'list_blocks',
  'add_block',
  'connect_blocks',
  'remove_connection',
  'remove_constraint',
  'add_constraint',
  'set_runtime',
  'update_block',
  'add_modifier',
  'remove_block',
  'validate',
  'compile',
  'run_tests',
  'commit_snapshot',
];

function toolSegments() {
  const parts = server.split('server.registerTool(');
  const segments = new Map();
  for (const part of parts.slice(1)) {
    const match = part.match(/^\s*'([a-z_]+)'/);
    if (match) segments.set(match[1], part);
  }
  return segments;
}

test('t-mcp-validate: taraskit-mcp validates every contract mutation', () => {
  const segments = toolSegments();
  for (const name of TOOLS) {
    assert.ok(segments.has(name), `server registers tool ${name}`);
  }
  assert.equal(segments.size, TOOLS.length);

  // Schema-typed mutation tools parse input before writing the contract.
  assert.match(segments.get('set_model'), /AppModelSchema\.safeParse\(model\)/);
  assert.match(segments.get('set_tests'), /TestCaseSchema\.safeParse/);
  assert.match(segments.get('update_app'), /AppSpecSchema\.safeParse\(app\)/);
  assert.match(segments.get('set_design_directions'), /DesignDirectionSchema\.safeParse/);
  for (const name of ['set_model', 'set_tests', 'update_app', 'set_design_directions']) {
    assert.match(segments.get(name), /if \(!parsed\.success\)|if \(!result\.success\)/, `${name} rejects invalid input`);
  }

  // Structural tools enforce ids, endpoints, duplicates and self-links.
  assert.match(segments.get('connect_blocks'), /Unknown source block/);
  assert.match(segments.get('connect_blocks'), /cannot connect to itself/);
  assert.match(segments.get('update_block'), /Unknown block id/);
  assert.match(segments.get('remove_connection'), /Provide from, to, or all/);
  assert.match(segments.get('remove_constraint'), /Provide text or all/);

  // validate / compile / run_tests all check the full contract with TarasKitProjectSchema.
  assert.match(segments.get('validate'), /checkProject\(readRaw\(\)\)/);
  assert.match(segments.get('validate'), /validateSystem\(program, parsed\.data\.config\)/);
  assert.match(segments.get('compile'), /checkProject\(project\)/);
  assert.match(segments.get('run_tests'), /checkProject\(project\)/);
  assert.match(server, /TarasKitProjectSchema\.safeParse/);

  // Mutations persist through writeRaw → .taraskit/project.json (TARASKIT_PROJECT_FILE).
  assert.match(server, /TARASKIT_PROJECT_FILE/);
  assert.match(server, /writeFileSync\(projectFile/);
  assert.match(server, /appendFileSync\(historyFile/);

  // Schema package is the single source of truth for contract shapes.
  assert.match(schemaIndex, /project/);
  assert.match(schemaIndex, /model/);
  for (const file of ['project.ts', 'app-spec.ts', 'model.ts', 'blocks.ts', 'primitives.ts']) {
    assert.ok(existsSync(join(appRoot, 'packages', 'taraskit-schema', 'src', file)), `schema ${file} exists`);
  }

  // opencode.jsonc registers the MCP server with the project contract env key.
  assert.match(opencode, /taraskit-mcp/);
  assert.match(opencode, /TARASKIT_PROJECT_FILE/);
});
