import { z } from 'zod';

export const FieldTypeSchema = z.enum(['text', 'email', 'select', 'textarea', 'number', 'date', 'tel']);

export const FieldSpecSchema = z
  .object({
    id: z.string().min(1).max(32).regex(/^[a-z][a-z0-9_]*$/, 'field ids are lowercase snake_case'),
    label: z.string().min(1).max(80),
    type: FieldTypeSchema,
    placeholder: z.string().max(120).optional(),
    required: z.boolean(),
    options: z.array(z.string().min(1).max(80)).max(40).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'select' && (!field.options || field.options.length < 1)) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'select fields need at least one option' });
    }
  });

export const ItemSpecSchema = z.object({
  id: z.string().min(1).max(48),
  title: z.string().min(1).max(80),
  subtitle: z.string().max(120),
  meta: z.string().max(120),
  detail: z.string().max(400).optional(),
  price: z.number().min(0).optional(),
  badge: z.string().max(40).optional(),
  capacity: z.number().int().min(0).optional(),
});

export const OutputKindSchema = z.enum(['confirmation', 'ticket', 'receipt', 'summary']);

export const ThemeNameSchema = z.enum(['clay', 'moss', 'butter', 'ocean', 'ink']);

export const MotifNameSchema = z.enum(['wheel', 'leaf', 'grain', 'wave', 'spark', 'grid']);

export const StorageSpecSchema = z.object({
  collection: z.string().min(1).max(40).regex(/^[a-z][a-z0-9_]*$/, 'collection is a lowercase snake_case table name'),
  label: z.string().min(1).max(60),
  unit: z.string().min(1).max(40),
  seedCount: z.number().int().min(0).max(100000),
});

export const ProcessingSpecSchema = z.object({
  verb: z.string().min(1).max(24),
  summary: z.string().max(240),
  rules: z.array(z.string().max(200)).max(12),
  priceFromItem: z.boolean(),
  capacityFromItem: z.boolean(),
  referencePrefix: z.string().min(2).max(4).regex(/^[A-Z0-9]+$/, 'reference prefix is 2–4 uppercase letters/digits'),
});

export const IoSpecSchema = z.object({
  inbound: z.string().min(1).max(40),
  outbound: z.string().min(1).max(60),
  outboundDetail: z.string().max(240),
});

export const OutputSpecSchema = z.object({
  kind: OutputKindSchema,
  label: z.string().min(1).max(40),
});

/**
 * AppSpec — the app's content + rules. Agent-authored from the brief; the
 * developer steers it through the brief or AI Co-op rather than editing it by hand.
 */
export const AppSpecSchema = z.object({
  title: z.string().min(1).max(60),
  kicker: z.string().max(80),
  headline: z.string().min(1).max(140),
  description: z.string().max(600),
  ctaLabel: z.string().min(1).max(40),
  formTitle: z.string().min(1).max(60),
  submitLabel: z.string().min(1).max(40),
  successTitle: z.string().min(1).max(80),
  successBody: z.string().min(1).max(400),
  itemsLabel: z.string().min(1).max(60),
  items: z.array(ItemSpecSchema).min(1).max(24),
  fields: z.array(FieldSpecSchema).min(1).max(16),
  storage: StorageSpecSchema,
  processing: ProcessingSpecSchema,
  io: IoSpecSchema,
  output: OutputSpecSchema,
  theme: ThemeNameSchema,
  motif: MotifNameSchema,
  tags: z.array(z.string().max(24)).max(8),
});

export type AppSpec = z.infer<typeof AppSpecSchema>;
export type FieldSpec = z.infer<typeof FieldSpecSchema>;
export type ItemSpec = z.infer<typeof ItemSpecSchema>;
