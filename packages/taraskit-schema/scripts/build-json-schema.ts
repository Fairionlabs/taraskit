import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  AppModelSchema,
  AppSpecSchema,
  AttachmentSchema,
  BlockOverrideSchema,
  BlockPortSchema,
  BlockStateSchema,
  BriefSchema,
  BuiltinBlockSchema,
  BUILTIN_BLOCKS,
  ConfigItemSchema,
  CustomBlockSchema,
  DesignHintsSchema,
  SCHEMA_VERSION,
  SlidersSchema,
  TarasKitProjectSchema,
  TestCaseSchema,
} from '../src/index.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'json-schema');
mkdirSync(outDir, { recursive: true });

function write(name: string, schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12' });
  writeFileSync(join(outDir, `${name}.schema.json`), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`wrote json-schema/${name}.schema.json`);
}

write('project', TarasKitProjectSchema);
write('app-spec', AppSpecSchema);
write('brief', BriefSchema);
write('sliders', SlidersSchema);
write('design-hints', DesignHintsSchema);
write('config-item', ConfigItemSchema);
write('test-case', TestCaseSchema);
write('attachment', AttachmentSchema);
write('block', CustomBlockSchema);
write('block-override', BlockOverrideSchema);
write('block-state', BlockStateSchema);
write('port', BlockPortSchema);
write('block-registry', z.array(BuiltinBlockSchema));
write('app-model', AppModelSchema);

writeFileSync(
  join(outDir, 'registry.json'),
  `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, builtinBlocks: BUILTIN_BLOCKS }, null, 2)}\n`,
);
console.log('wrote json-schema/registry.json');
