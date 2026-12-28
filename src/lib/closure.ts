import { MODIFIER_KEYS } from '../data/blocks';
import type { AppSpec, BlockKey, OptionalMap } from '../types';

/** Who the app talks to, derived from the brief + the interface toggles. */
export interface AudienceSet {
  human: boolean;
  program: boolean;
  agent: boolean;
  message: boolean;
}

export function computeAudiences(spec: AppSpec, optional: OptionalMap): AudienceSet {
  return {
    human: spec.fields.length > 0 || spec.items.length > 0,
    program: Boolean(optional.api),
    agent: Boolean(optional.mcp),
    message: Boolean(spec.io?.outbound?.trim()),
  };
}

/**
 * Per-app minimum viable closure: the smallest set of core blocks that makes
 * this app work as intended on one machine. Derived from the brief, never a
 * fixed list — an API-only or agent-only app simply never gets a UI block.
 *
 * Rule: every audience gets its interface; processing + store close the loop.
 */
export function computeClosure(spec: AppSpec, optional: OptionalMap): BlockKey[] {
  const audiences = computeAudiences(spec, optional);
  const keys: BlockKey[] = [];
  if (audiences.human) keys.push('ui');
  if (audiences.message) keys.push('io');
  if (audiences.program) keys.push('api');
  if (audiences.agent) keys.push('mcp');
  if (spec.processing) keys.push('processing');
  if (spec.storage?.collection) keys.push('storage');
  return keys;
}

/** Blocks the program actually ships: closure (minus removals) + active modifiers. */
export function computeProgramKeys(spec: AppSpec, optional: OptionalMap, removedCore: BlockKey[]): BlockKey[] {
  const removed = new Set(removedCore);
  const closure = computeClosure(spec, optional).filter((key) => !removed.has(key));
  const modifiers = MODIFIER_KEYS.filter((key) => Boolean(optional[key]));
  return [...closure, ...modifiers];
}

export function closureSummary(spec: AppSpec, optional: OptionalMap): string {
  const audiences = computeAudiences(spec, optional);
  const names = [
    audiences.human ? 'people' : null,
    audiences.program ? 'programs' : null,
    audiences.agent ? 'agents' : null,
    audiences.message ? 'messages' : null,
  ].filter(Boolean);
  return names.length ? `talks to ${names.join(' · ')}` : 'no audience yet';
}
