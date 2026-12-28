import { z } from 'zod';

/** Version of the contract. Bump on any breaking change; see README. */
export const SCHEMA_VERSION = '0.2.0' as const;
/** Contracts written before the App Model (0.2.0) still load. */
export const LEGACY_SCHEMA_VERSIONS = ['0.1.0'] as const;

/** Known built-in ids plus developer-authored custom block ids (lowercase slug). */
export const BlockKeySchema = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-z][a-z0-9-]*$/, 'block ids are lowercase slugs (a-z, 0-9, -)');

export const BlockKindSchema = z.enum(['interface', 'processor', 'store', 'modifier', 'dependency']);

/** Who is on the far side of an external port. */
export const AudienceSchema = z.enum(['human', 'program', 'agent', 'message']);

export const LaneIdSchema = z.enum(['interfaces', 'loop', 'modifiers']);

export const PortDirectionSchema = z.enum(['in', 'out']);

export const PortBoundarySchema = z.enum(['internal', 'external']);

/**
 * A port carries the direction. Blocks do not have an "input/output" kind —
 * they expose in/out ports.
 */
export const BlockPortSchema = z
  .object({
    name: z.string().min(1).max(32),
    direction: PortDirectionSchema,
    type: z.string().min(1).max(40),
    boundary: PortBoundarySchema,
    audience: AudienceSchema.optional(),
    channel: z.string().min(1).max(24).optional(),
    /** Wire/protocol on this port (REST, SQL, import, event, MCP…). */
    protocol: z.string().min(1).max(24).optional(),
  })
  .superRefine((port, ctx) => {
    if (port.boundary === 'external' && !port.audience) {
      ctx.addIssue({ code: 'custom', path: ['audience'], message: 'external ports need an audience' });
    }
    if (port.boundary === 'internal' && port.audience) {
      ctx.addIssue({ code: 'custom', path: ['audience'], message: 'internal ports do not take an audience' });
    }
  });

export type BlockKey = z.infer<typeof BlockKeySchema>;
export type BlockKind = z.infer<typeof BlockKindSchema>;
export type Audience = z.infer<typeof AudienceSchema>;
export type LaneId = z.infer<typeof LaneIdSchema>;
export type BlockPort = z.infer<typeof BlockPortSchema>;
