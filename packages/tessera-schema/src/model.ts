import { z } from 'zod';

/**
 * App Model — the application behaviour layer attached to blocks:
 * Store.entities, Logic.flows, UI.views, Auth.roles, Queue.jobs + integrations.
 * Finite vocabulary so the compiler, interpreter, tests and builder all understand it.
 */

export const ModelIdSchema = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-z][a-z0-9_]*$/, 'model ids are lowercase snake_case');

export const ModelFieldTypeSchema = z.enum([
  'text',
  'number',
  'boolean',
  'date',
  'enum',
  'relation',
  'json',
  'email',
  'tel',
]);

export const EntityFieldSchema = z
  .object({
    id: ModelIdSchema,
    label: z.string().min(1).max(80),
    type: ModelFieldTypeSchema,
    required: z.boolean().optional(),
    options: z.array(z.string().min(1).max(80)).max(40).optional(),
    /** For type "relation": the target entity id + cardinality. */
    relation: z
      .object({
        entity: ModelIdSchema,
        kind: z.enum(['one', 'many']).optional(),
      })
      .optional(),
    note: z.string().max(160).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'enum' && (!field.options || field.options.length < 1)) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'enum fields need at least one option' });
    }
    if (field.type === 'relation' && !field.relation) {
      ctx.addIssue({ code: 'custom', path: ['relation'], message: 'relation fields need a target entity' });
    }
  });

export const EntitySchema = z.object({
  id: ModelIdSchema,
  name: z.string().min(1).max(60),
  fields: z.array(EntityFieldSchema).min(1).max(48),
  /** Tenant-scoped entities are filtered by the current tenant at runtime. */
  tenantScoped: z.boolean().optional(),
  note: z.string().max(200).optional(),
});

export const FlowStepOpSchema = z.enum([
  'validate',
  'compute',
  'read',
  'create',
  'update',
  'delete',
  'emit',
  'notify',
  'call',
  'wait',
]);

export const FlowStepSchema = z
  .object({
    op: FlowStepOpSchema,
    /** Optional condition (simple expression or prose the interpreter understands). */
    when: z.string().max(160).optional(),
    entity: ModelIdSchema.optional(),
    fields: z.array(ModelIdSchema).max(24).optional(),
    /** compute: target field; notify/call: target name. */
    field: z.string().min(1).max(48).optional(),
    /** compute: expression; update/create: value or assignment summary. */
    value: z.string().max(240).optional(),
    /** call/notify/emit: integration or channel id. */
    target: z.string().max(60).optional(),
    note: z.string().max(160).optional(),
  })
  .superRefine((step, ctx) => {
    if (['create', 'update', 'delete', 'read'].includes(step.op) && !step.entity) {
      ctx.addIssue({ code: 'custom', path: ['entity'], message: `${step.op} steps need an entity` });
    }
  });

export const FlowInputSchema = z.object({
  id: ModelIdSchema,
  label: z.string().min(1).max(80),
  type: ModelFieldTypeSchema,
  required: z.boolean().optional(),
});

export const FlowSchema = z.object({
  id: ModelIdSchema,
  label: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  input: z.array(FlowInputSchema).max(24).optional(),
  steps: z.array(FlowStepSchema).min(1).max(24),
  output: z
    .object({
      entity: ModelIdSchema.optional(),
      message: z.string().max(200).optional(),
    })
    .optional(),
});

export const ViewSchema = z.object({
  id: ModelIdSchema,
  label: z.string().min(1).max(80),
  kind: z.enum(['form', 'list', 'detail', 'dashboard']),
  entity: ModelIdSchema.optional(),
  fields: z.array(ModelIdSchema).max(32).optional(),
  /** Roles allowed to see this view (empty/omitted = everyone). */
  roles: z.array(ModelIdSchema).max(12).optional(),
  /** Flow ids this view can trigger. */
  actions: z.array(ModelIdSchema).max(12).optional(),
  description: z.string().max(200).optional(),
});

export const RoleSchema = z.object({
  id: ModelIdSchema,
  name: z.string().min(1).max(60),
  views: z.array(ModelIdSchema).max(24).optional(),
  actions: z.array(ModelIdSchema).max(24).optional(),
  rules: z.array(z.string().min(1).max(160)).max(8).optional(),
});

export const JobSchema = z.object({
  id: ModelIdSchema,
  label: z.string().min(1).max(80),
  trigger: z.enum(['schedule', 'event', 'webhook']),
  /** schedule: cron-ish text; event: entity.event; webhook: path. */
  schedule: z.string().max(80).optional(),
  event: z.string().max(80).optional(),
  flow: ModelIdSchema,
});

export const IntegrationSchema = z.object({
  id: ModelIdSchema,
  label: z.string().min(1).max(80),
  provider: z.string().min(1).max(60),
  envKey: z.string().min(1).max(64).regex(/^[A-Z][A-Z0-9_]*$/, 'env keys are UPPER_SNAKE_CASE').optional(),
  flow: ModelIdSchema.optional(),
});

export const AppModelSchema = z.object({
  entities: z.array(EntitySchema).max(24).default([]),
  flows: z.array(FlowSchema).max(32).default([]),
  views: z.array(ViewSchema).max(24).default([]),
  roles: z.array(RoleSchema).max(12).default([]),
  jobs: z.array(JobSchema).max(12).default([]),
  integrations: z.array(IntegrationSchema).max(12).default([]),
});

export type ModelFieldType = z.infer<typeof ModelFieldTypeSchema>;
export type EntityField = z.infer<typeof EntityFieldSchema>;
export type Entity = z.infer<typeof EntitySchema>;
export type FlowStep = z.infer<typeof FlowStepSchema>;
export type FlowInput = z.infer<typeof FlowInputSchema>;
export type Flow = z.infer<typeof FlowSchema>;
export type View = z.infer<typeof ViewSchema>;
export type Role = z.infer<typeof RoleSchema>;
export type Job = z.infer<typeof JobSchema>;
export type Integration = z.infer<typeof IntegrationSchema>;
export type AppModel = z.infer<typeof AppModelSchema>;
