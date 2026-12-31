// Pseudocode translator tests (studio-ui block): deterministic offline code → steps.
// Covers contract case t-pseudocode (offline heuristic part).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerTsHooks } from './ts-hooks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
registerTsHooks();

const { pseudocodeFromCode, hashSource } = await import(pathToFileURL(join(appRoot, 'src/lib/pseudocode.ts')).href);

test('pseudocode: JS file becomes readable steps (no AI, no network)', () => {
  const code = `import { json } from './http.js';

export async function createTask(request, env, role) {
  const body = await request.json();
  if (!body.title) return json({ error: 'title required' }, 400);
  if (role === 'viewer') return json({ error: 'forbidden' }, 403);
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO tasks (id, title) VALUES (?, ?)').bind(id, body.title).run();
  return json({ id, title: body.title }, 201);
}
`;
  const steps = pseudocodeFromCode('backend/worker.js', code);
  assert.match(steps, /^Uses \.\/http\.js/m);
  assert.match(steps, /^createTask\(request, env, role\):$/m);
  assert.match(steps, /^ {2}Read request body as JSON$/m);
  assert.match(steps, /^ {2}If not body\.title → Respond 400 with error "title required"$/m);
  assert.match(steps, /^ {2}If role is viewer → Respond 403 with error "forbidden"$/m);
  assert.match(steps, /^ {2}Generate a new id$/m);
  assert.match(steps, /^ {2}Write to tasks \(INSERT\)$/m);
  assert.match(steps, /^ {2}Respond 201 with data$/m);
});

test('pseudocode: TSX components render loops and interactive tags', () => {
  const tsx = `export default function App({ tasks }) {
  return (
    <main>
      <h1>Tasks</h1>
      {tasks.map((task) => (
        <button onClick={() => open(task.id)}>{task.title}</button>
      ))}
    </main>
  );
}`;
  const steps = pseudocodeFromCode('frontend/App.tsx', tsx);
  assert.match(steps, /^Component App\(\{ tasks \}\)$/m);
  assert.match(steps, /^ {2}Render <main>$/m);
  assert.match(steps, /^ {2}For each task in tasks:$/m);
  assert.match(steps, /^ {4}Render <button> \(interactive\)$/m);
  assert.doesNotMatch(steps, /Do \)/);
});

test('pseudocode: SQL, JSON and CSS get simple structure summaries; hashes are stable', () => {
  const sql = pseudocodeFromCode(
    'database/schema.sql',
    'CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY);\nCREATE INDEX idx_tasks ON tasks(id);\nSELECT * FROM tasks;',
  );
  assert.match(sql, /^Create table tasks$/m);
  assert.match(sql, /^Create index idx_tasks$/m);
  assert.match(sql, /^Read from tasks \(SELECT\)$/m);

  const json = pseudocodeFromCode('app/config.json', '{"title":"Demo","items":[1,2,3]}');
  assert.match(json, /Key title: "Demo"/);
  assert.match(json, /Key items: list of 3/);

  const css = pseudocodeFromCode('app/styles.css', '.hero {\n  color: red;\n}\n@media (max-width: 600px) {\n  .hero { color: blue; }\n}');
  assert.match(css, /^Style \.hero$/m);
  assert.match(css, /^Responsive: @media \(max-width: 600px\)$/m);

  const a = hashSource('const a = 1;');
  assert.match(a, /^[a-z0-9]{7}$/);
  assert.equal(a, hashSource('const a = 1;'));
  assert.notEqual(a, hashSource('const a = 2;'));
});
