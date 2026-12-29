import { z } from 'zod';
import { AppSpecSchema } from './app-spec.ts';
import { BlockStateSchema, BUILTIN_BLOCK_KEYS } from './blocks.ts';
import { BlockKeySchema, LEGACY_SCHEMA_VERSIONS, SCHEMA_VERSION } from './primitives.ts';

/* --------------------------------------------------------------------------
   Brief — developer-authored
   -------------------------------------------------------------------------- */

export const BriefSchema = z.object({
  name: z.string().max(60).optional(),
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

export const DesignIdSchema = z.string().min(1).max(48);

export const DesignLayoutSchema = z.enum(['split', 'paper', 'grid', 'showcase', 'poster']);
export const DesignRadiusSchema = z.enum(['soft', 'sharp', 'round']);
export const DesignDensitySchema = z.enum(['airy', 'compact']);

export const PrototypePrimaryKindSchema = z.enum([
  'game',
  'catalog',
  'form',
  'calculator',
  'editor',
  'dashboard',
  'chat',
  'other',
]);

export const PrototypeSectionKindSchema = z.enum([
  'hero',
  'board',
  'cards',
  'list',
  'form',
  'stats',
  'steps',
  'tabs',
  'text',
  'result',
]);

export const PrototypeItemSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().max(80).optional(),
  hint: z.string().max(160).optional(),
});

export const PrototypeSectionSchema = z.object({
  id: z.string().min(1).max(48),
  kind: PrototypeSectionKindSchema,
  title: z.string().max(100).optional(),
  copy: z.string().max(320).optional(),
  variant: z.string().max(40).optional(),
  columns: z.number().int().min(1).max(6).optional(),
  items: z.array(PrototypeItemSchema).max(12).optional(),
  fieldIds: z.array(z.string().min(1).max(48)).max(12).optional(),
  actionLabel: z.string().max(40).optional(),
});

export const PrototypeBlueprintSchema = z.object({
  summary: z.string().min(1).max(400),
  primaryKind: PrototypePrimaryKindSchema,
  interaction: z.array(z.string().min(1).max(180)).max(10).optional(),
  sections: z.array(PrototypeSectionSchema).min(1).max(10),
});

export const DesignDirectionSchema = z.object({
  id: DesignIdSchema,
  name: z.string().min(1).max(60),
  essence: z.string().min(1).max(280),
  tags: z.array(z.string().min(1).max(32)).max(6),
  layout: DesignLayoutSchema,
  radius: DesignRadiusSchema,
  display: z.enum(['serif', 'sans']),
  density: DesignDensitySchema,
  bg: HexColorSchema,
  card: HexColorSchema,
  ink: HexColorSchema,
  accent: HexColorSchema,
  soft: HexColorSchema,
  muted: HexColorSchema,
  danger: HexColorSchema,
  dark: z.boolean(),
  source: z.enum(['scripted', 'agent']).optional(),
  cueFrom: z.string().max(80).optional(),
  references: z.array(z.string().min(1).max(160)).max(8).optional(),
  prototype: PrototypeBlueprintSchema.optional(),
});

export const ReferenceProfileSchema = z.object({
  feel: z.string().max(160).optional(),
  typography: z.string().max(200).optional(),
  layout: z.string().max(200).optional(),
  surfaces: z.string().max(160).optional(),
  motion: z.string().max(160).optional(),
  density: DesignDensitySchema.optional(),
  radius: DesignRadiusSchema.optional(),
  display: z.enum(['serif', 'sans']).optional(),
  principles: z.array(z.string().max(200)).max(6).optional(),
});

export const ReferenceCueSchema = z.object({
  source: z.string().min(1).max(160),
  kind: z.enum(['link', 'image']),
  palette: z
    .object({
      background: HexColorSchema.optional(),
      card: HexColorSchema.optional(),
      ink: HexColorSchema.optional(),
      accent: HexColorSchema.optional(),
    })
    .optional(),
  profile: ReferenceProfileSchema.optional(),
  notes: z.array(z.string().max(200)).max(8).optional(),
});

export const DesignStateSchema = z.object({
  designId: DesignIdSchema,
  hints: DesignHintsSchema,
  directions: z.array(DesignDirectionSchema).max(6).optional(),
  references: z.array(ReferenceCueSchema).max(12).optional(),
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

export const TarasKitProjectSchema = z
  .object({
    schemaVersion: z.union([z.literal(SCHEMA_VERSION), ...LEGACY_SCHEMA_VERSIONS.map((version) => z.literal(version))]),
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
    const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;

    project.blocks.custom.forEach((block, index) => {
      if (block.parent) {
        if (block.parent === block.id) {
          ctx.addIssue({ code: 'custom', path: ['blocks', 'custom', index, 'parent'], message: 'a block cannot be its own parent' });
        } else if (!knownIds.has(block.parent)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'custom', index, 'parent'],
            message: `parent references unknown block: ${block.parent}`,
          });
        }
      }
      (block.appliesTo ?? []).forEach((target, targetIndex) => {
        if (!knownIds.has(target)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'custom', index, 'appliesTo', targetIndex],
            message: `appliesTo references unknown block: ${target}`,
          });
        }
      });
    });

    (project.blocks.connections ?? []).forEach((connection, index) => {
      const from = rootOf(connection.from);
      const to = rootOf(connection.to);
      if (!knownIds.has(from)) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks', 'connections', index, 'from'],
          message: `connection references unknown block: ${from}`,
        });
      }
      if (!knownIds.has(to)) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks', 'connections', index, 'to'],
          message: `connection references unknown block: ${to}`,
        });
      }
      if (from === to) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks', 'connections', index],
          message: 'a block cannot connect to itself',
        });
      }
    });

    // App Model references (entities/flows/views/roles/jobs/integrations).
    const model = project.blocks.model;
    if (model) {
      const entityIds = new Set<string>();
      model.entities.forEach((entity, index) => {
        if (entityIds.has(entity.id)) {
          ctx.addIssue({ code: 'custom', path: ['blocks', 'model', 'entities', index, 'id'], message: `duplicate entity id: ${entity.id}` });
        }
        entityIds.add(entity.id);
      });
      model.entities.forEach((entity, index) => {
        entity.fields.forEach((field, fieldIndex) => {
          if (field.type === 'relation' && field.relation && !entityIds.has(field.relation.entity)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'entities', index, 'fields', fieldIndex, 'relation', 'entity'],
              message: `relation references unknown entity: ${field.relation.entity}`,
            });
          }
        });
      });
      const flowIds = new Set<string>();
      model.flows.forEach((flow, index) => {
        if (flowIds.has(flow.id)) {
          ctx.addIssue({ code: 'custom', path: ['blocks', 'model', 'flows', index, 'id'], message: `duplicate flow id: ${flow.id}` });
        }
        flowIds.add(flow.id);
      });
      model.flows.forEach((flow, index) => {
        flow.steps.forEach((step, stepIndex) => {
          if (step.entity && !entityIds.has(step.entity)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'flows', index, 'steps', stepIndex, 'entity'],
              message: `flow step references unknown entity: ${step.entity}`,
            });
          }
        });
        if (flow.output?.entity && !entityIds.has(flow.output.entity)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'model', 'flows', index, 'output', 'entity'],
            message: `flow output references unknown entity: ${flow.output.entity}`,
          });
        }
      });
      const roleIds = new Set<string>();
      model.roles.forEach((role, index) => {
        if (roleIds.has(role.id)) {
          ctx.addIssue({ code: 'custom', path: ['blocks', 'model', 'roles', index, 'id'], message: `duplicate role id: ${role.id}` });
        }
        roleIds.add(role.id);
      });
      const viewIds = new Set<string>();
      model.views.forEach((view, index) => {
        if (viewIds.has(view.id)) {
          ctx.addIssue({ code: 'custom', path: ['blocks', 'model', 'views', index, 'id'], message: `duplicate view id: ${view.id}` });
        }
        viewIds.add(view.id);
      });
      model.views.forEach((view, index) => {
        if (view.entity && !entityIds.has(view.entity)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'model', 'views', index, 'entity'],
            message: `view references unknown entity: ${view.entity}`,
          });
        }
        (view.roles ?? []).forEach((roleId, roleIndex) => {
          if (!roleIds.has(roleId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'views', index, 'roles', roleIndex],
              message: `view references unknown role: ${roleId}`,
            });
          }
        });
        (view.actions ?? []).forEach((flowId, actionIndex) => {
          if (!flowIds.has(flowId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'views', index, 'actions', actionIndex],
              message: `view references unknown flow: ${flowId}`,
            });
          }
        });
      });
      model.roles.forEach((role, index) => {
        (role.views ?? []).forEach((viewId, viewIndex) => {
          if (!viewIds.has(viewId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'roles', index, 'views', viewIndex],
              message: `role references unknown view: ${viewId}`,
            });
          }
        });
        (role.actions ?? []).forEach((flowId, actionIndex) => {
          if (!flowIds.has(flowId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['blocks', 'model', 'roles', index, 'actions', actionIndex],
              message: `role references unknown flow: ${flowId}`,
            });
          }
        });
      });
      model.jobs.forEach((job, index) => {
        if (!flowIds.has(job.flow)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'model', 'jobs', index, 'flow'],
            message: `job references unknown flow: ${job.flow}`,
          });
        }
      });
      model.integrations.forEach((integration, index) => {
        if (integration.flow && !flowIds.has(integration.flow)) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', 'model', 'integrations', index, 'flow'],
            message: `integration references unknown flow: ${integration.flow}`,
          });
        }
      });
    }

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
export type TarasKitProject = z.infer<typeof TarasKitProjectSchema>;
