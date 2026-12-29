import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TarasKitProjectSchema } from '../src/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(join(root, 'examples/kiln-and-co.project.json'), 'utf8');
const parsed = TarasKitProjectSchema.safeParse(JSON.parse(raw));

if (!parsed.success) {
  console.error('Sample project is NOT valid:');
  console.error(JSON.stringify(parsed.error.issues, null, 2));
  process.exit(1);
}

const project = parsed.data;
console.log('Sample project is valid.');
console.log(`  schemaVersion: ${project.schemaVersion}`);
console.log(`  app: ${project.app.title} · ${project.app.items.length} items · ${project.app.fields.length} fields`);
console.log(`  custom blocks: ${project.blocks.custom.length} · overrides: ${Object.keys(project.blocks.overrides).length}`);
console.log(`  enabled: ${Object.keys(project.blocks.enabled).join(', ') || 'none'}`);
console.log(`  config: ${project.config.length} items · tests: ${project.tests.cases.length} cases`);
