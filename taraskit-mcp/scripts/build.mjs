import { rolldown } from 'rolldown';
import { mkdirSync } from 'node:fs';

mkdirSync(new URL('../dist', import.meta.url), { recursive: true });

const bundle = await rolldown({ input: new URL('../src/server.ts', import.meta.url).pathname });
await bundle.write({ file: new URL('../dist/server.js', import.meta.url).pathname, format: 'esm' });
await bundle.close();
console.log('built taraskit-mcp/dist/server.js');
