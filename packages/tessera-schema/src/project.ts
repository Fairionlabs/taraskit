import { z } from 'zod';
import { AppSpecSchema } from './app-spec.ts';
import { BlockStateSchema, BUILTIN_BLOCK_KEYS } from './blocks.ts';
import { BlockKeySchema, SCHEMA_VERSION } from './primitives.ts';

/* --------------------------------------------------------------------------
   Brief — developer-authored
   -------------------------------------------------------------------------- */

export const BriefSchema = z.object({
  idea: z.string().min(1).max(280),
  problem: z.string().max(260),
  audience: z.string().max(140),
  directionCount: z.number().int().min(0).max(5),
});

/* --------------------------------------------------------------------------
   Tuning — developer-authored
   -------------------------------------------------------------------------- */

export const SliderKeySchema = z.enum([
  'performance',
  'speed',
  'reliability',
  'concurrency',
  'cost',
  'security',
  'observability',
  'consistency',
]);

export const SlidersSchema = z.object({
  performance: z.number().int().min(0).max(100),
  speed: z.number().int().min(0).max(100),
  reliability: z.number().int().min(0).max(100),
  concurrency: z.number().int().min(0).max(100),
  cost: z.number().int().min(0).max(100),
  security: z.number().int().min(0).max(100),
  observability: z.number().int().min(0).max(100),
  consistency: z.number().int().min(0).max(100),
});

/* --------------------------------------------------------------------------
   Design — developer-authored hints
   -------------------------------------------------------------------------- */

export const HexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i, 'colour hint is a #rrggbb hex value');

export const DesignHintsSchema = z.object({
  accent: HexColorSchema.nullable(),
  background: HexColorSchema.nullable(),
  text: HexColorSchema.nullable(),
  surface: HexColorSchema.nullable(),
  inspiration: z.array(z.string().min(1).max(200)).max(5),
});

export const DesignIdSchema = z.enum(['signature', 'swiss', 'midnight', 'gallery']);

export const DesignStateSchema = z.object({
  designId: DesignIdSchema,
  hints: DesignHintsSchema,
});

/* --------------------------------------------------------------------------
   Config — shared: AI proposes from blocks, developer adds/edits/removes
   -------------------------------------------------------------------------- */

export const ConfigEnvSchema = z.enum(['production', 'preview', 'local']);

export const ConfigItemSchema = z.object({
  id: z.string().min(1).max(48),
  key: z.string().min(1).max(64).regex(/^[A-Z][A-Z0-9_]*$/, 'config keys are UPPER_SNAKE_CASE'),
  provider: z.string().min(1).max(64),
  env: ConfigEnvSchema,
  note: z.string().max(160),
  origin: z.enum(['generated', 'custom']),
  edited: z.boolean(),
});

/* --------------------------------------------------------------------------
   Tests — shared: generated defaults + developer edits
   -------------------------------------------------------------------------- */

export const TestKindSchema = z.enum(['contract', 'validation', 'unit', 'integration', 'e2e']);

export const TestTargetSchema = z.union([z.literal('program'), BlockKeySchema]);

export const TestCaseSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(90),
  target: TestTargetSchema,
  kind: TestKindSchema,
  expectation: z.string().max(240),
  origin: z.enum(['generated', 'custom']),
  enabled: z.boolean(),
});

export const TestRunModeSchema = z.enum(['demand', 'deploy', 'both']);

export const TestStateSchema = z.object({
  cases: z.array(TestCaseSchema).max(64),
  runMode: TestRunModeSchema,
});

/* --------------------------------------------------------------------------
   Context — developer-authored
   -------------------------------------------------------------------------- */

export const AttachmentSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  type: z.string().min(1).max(80),
  size: z.number().int().min(0),
  dataUrl: z.string().startsWith('data:image/').optional(),
  text: z.string().max(120000).optional(),
  role: z.literal('design').optional(),
});

export const ContextSchema = z.object({
  attachments: z.array(AttachmentSchema).max(12),
  links: z.array(z.string().url().max(200)).max(12),
});

/* --------------------------------------------------------------------------
   The contract: everything the compiler consumes for one project
   -------------------------------------------------------------------------- */

export const TesseraProjectSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    brief: BriefSchema,
    app: AppSpecSchema,
    blocks: BlockStateSchema,
    tuning: SlidersSchema,
    design: DesignStateSchema,
    config: z.array(ConfigItemSchema).max(64),
    tests: TestStateSchema,
    context: ContextSchema,
  })
  .superRefine((project, ctx) => {
    const seenCustom = new Set<string>();
    project.blocks.custom.forEach((block, index) => {
      if (seenCustom.has(block.id)) {
        ctx.addIssue({ code: 'custom', path: ['blocks', 'custom', index, 'id'], message: `duplicate custom block id: ${block.id}` });
      }
      seenCustom.add(block.id);
    });

    const knownIds = new Set<string>([...BUILTIN_BLOCK_KEYS, ...project.blocks.custom.map((block) => block.id)]);
    project.tests.cases.forEach((test, index) => {
      if (test.target !== 'program' && !knownIds.has(test.target)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tests', 'cases', index, 'target'],
          message: `test targets unknown block: ${test.target}`,
        });
      }
    });
  });

export type Brief = z.infer<typeof BriefSchema>;
export type Sliders = z.infer<typeof SlidersSchema>;
export type DesignHints = z.infer<typeof DesignHintsSchema>;
export type ConfigItem = z.infer<typeof ConfigItemSchema>;
export type TestCase = z.infer<typeof TestCaseSchema>;
export type TestRunMode = z.infer<typeof TestRunModeSchema>;
export type Attachment = z.infer<typeof AttachmentSchema>;
export type TesseraProject = z.infer<typeof TesseraProjectSchema>;
