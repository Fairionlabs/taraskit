import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = '/tmp/opencode/taraskit-mcp-test';
mkdirSync(dir, { recursive: true });
const projectFile = join(dir, 'project.json');
copyFileSync(new URL('../../packages/taraskit-schema/examples/kiln-and-co.project.json', import.meta.url), projectFile);

const transport = new StdioClientTransport({
  command: 'node',
  args: [new URL('../dist/server.js', import.meta.url).pathname],
  env: { ...process.env, TARASKIT_PROJECT_FILE: projectFile },
});
const client = new Client({ name: 'smoke', version: '0.1.0' });
await client.connect(transport);

const tools = await client.listTools();
console.log('tools:', tools.tools.map((t) => t.name).join(', '));

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content?.[0]?.text ?? '';
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { isError: Boolean(result.isError), parsed };
}

const validate = await call('validate');
console.log('validate:', JSON.stringify(validate.parsed));

const blocks = await call('list_blocks');
console.log('blocks:', blocks.parsed.map((b) => `${b.id}:${b.kind}`).join(', '));

const compile = await call('compile', { includeCode: false });
console.log('compile:', compile.parsed.ok, compile.parsed.target, compile.parsed.blocks.length, 'blocks');

const tests = await call('run_tests');
console.log('run_tests:', `${tests.parsed.passed} passed, ${tests.parsed.failed} failed`);

const add = await call('add_block', {
  kind: 'modifier',
  label: 'PDF export',
  role: 'Renders a PDF receipt',
  ports: [{ name: 'file', direction: 'out', type: 'File' }],
});
console.log('add_block:', add.isError ? add.parsed : add.parsed.block.id);

const update = await call('update_block', { id: 'storage', role: 'Persists bookings with an audit trail', lane: 'loop' });
console.log('update_block:', update.parsed.ok, update.parsed.id);

const modifier = await call('add_modifier', { key: 'cache' });
console.log('add_modifier:', modifier.parsed.ok, modifier.parsed.enabled);

const validate2 = await call('validate');
console.log('validate after edits:', JSON.stringify(validate2.parsed));

const commit = await call('commit_snapshot', { message: 'AI Co-op: add PDF export' });
console.log('commit_snapshot:', commit.parsed.commit.id, commit.parsed.commit.message);

await client.close();
