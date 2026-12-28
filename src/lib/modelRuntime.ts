import type {
  AppModel,
  AppSpec,
  Entity,
  Flow,
  FlowStep,
  Job,
  ModelFieldType,
  Role,
  View,
} from '../types';

export interface ModelRecord {
  id: string;
  reference?: string;
  tenantId?: string;
  createdAt: number;
  [key: string]: unknown;
}

export interface ModelEvent {
  kind: 'validate' | 'compute' | 'read' | 'create' | 'update' | 'delete' | 'emit' | 'notify' | 'call' | 'wait';
  target?: string;
  detail: string;
  at: number;
}

export interface ModelState {
  model: AppModel;
  tenantId: string;
  records: Record<string, ModelRecord[]>;
  events: ModelEvent[];
  sequence: number;
}

export interface FlowResult {
  ok: boolean;
  flowId: string;
  errors: Record<string, string>;
  message?: string;
  record?: ModelRecord;
  records?: ModelRecord[];
  events: ModelEvent[];
}

export interface FlowOptions {
  roleId?: string;
  tenantId?: string;
  now?: number;
  seed?: number;
}

export function createModelState(model: AppModel, options: { tenantId?: string } = {}): ModelState {
  const records: Record<string, ModelRecord[]> = {};
  model.entities.forEach((entity) => {
    records[entity.id] = [];
  });
  return {
    model,
    tenantId: options.tenantId ?? 'default',
    records,
    events: [],
    sequence: 0,
  };
}

export function cloneModelState(state: ModelState): ModelState {
  return {
    ...state,
    records: Object.fromEntries(Object.entries(state.records).map(([id, list]) => [id, list.map((record) => ({ ...record }))])),
    events: state.events.map((event) => ({ ...event })),
  };
}

/** True when the model is more than the AppSpec-derived single form shape. */
export function isRichModel(model: AppModel | undefined): boolean {
  if (!model) return false;
  return (
    model.entities.length > 1 ||
    model.flows.length > 1 ||
    model.views.length > 1 ||
    model.roles.length > 1 ||
    model.jobs.length > 0
  );
}

export function entityById(model: AppModel, id: string): Entity | undefined {
  return model.entities.find((entity) => entity.id === id);
}

export function flowById(model: AppModel, id: string): Flow | undefined {
  return model.flows.find((flow) => flow.id === id);
}

export function viewById(model: AppModel, id: string): View | undefined {
  return model.views.find((view) => view.id === id);
}

export function roleById(model: AppModel, id: string): Role | undefined {
  return model.roles.find((role) => role.id === id);
}

/** Views visible to a role (no roles listed on the view = visible to everyone). */
export function viewsForRole(model: AppModel, roleId: string): View[] {
  return model.views.filter((view) => !view.roles?.length || view.roles.includes(roleId));
}

/** Whether a role may trigger a flow (undefined role allows everything). */
export function canRoleRunFlow(model: AppModel, roleId: string | undefined, flowId: string): boolean {
  if (!roleId) return true;
  const role = roleById(model, roleId);
  if (!role) return true;
  if (!role.actions?.length) return true;
  return role.actions.includes(flowId);
}

function truthy(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'string') return !/^(false|0|no)$/i.test(value.trim());
  return Boolean(value);
}

function resolveValue(expr: string | undefined, input: Record<string, unknown>, record?: ModelRecord): unknown {
  if (expr === undefined) return undefined;
  const text = expr.trim();
  const inputMatch = text.match(/^input\.([a-z0-9_]+)$/i);
  if (inputMatch) return input[inputMatch[1]];
  const fieldMatch = text.match(/^record\.([a-z0-9_]+)$/i);
  if (fieldMatch) return record?.[fieldMatch[1]];
  if (text === 'today') return new Date().toISOString().slice(0, 10);
  if (text === 'now') return Date.now();
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (/^true$|^false$/i.test(text)) return text.toLowerCase() === 'true';
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

/** Minimal deterministic condition evaluator for flow steps (`when`). */
export function evaluateWhen(when: string | undefined, input: Record<string, unknown>, record?: ModelRecord): boolean {
  if (!when || !when.trim()) return true;
  const text = when.trim();
  const present = text.match(/^([a-z0-9_.]+)\s+is\s+present$/i);
  if (present) {
    const key = present[1];
    const value = key.startsWith('input.') ? input[key.slice(6)] : record?.[key];
    return truthy(value);
  }
  const compare = text.match(/^([a-z0-9_.]+)\s*(<=|>=|==|!=|<|>)\s*(.+)$/i);
  if (compare) {
    const [, key, operator, rawRight] = compare;
    const left = key.startsWith('input.') ? input[key.slice(6)] : record?.[key];
    const right = resolveValue(rawRight, input, record);
    if (operator === '==') return String(left ?? '') === String(right ?? '');
    if (operator === '!=') return String(left ?? '') !== String(right ?? '');
    const leftNum = Number(left);
    const rightNum = Number(right);
    if (!Number.isNaN(leftNum) && !Number.isNaN(rightNum)) {
      if (operator === '<=') return leftNum <= rightNum;
      if (operator === '>=') return leftNum >= rightNum;
      if (operator === '<') return leftNum < rightNum;
      return leftNum > rightNum;
    }
    const leftText = String(left ?? '');
    const rightText = String(right ?? '');
    if (operator === '<=') return leftText <= rightText;
    if (operator === '>=') return leftText >= rightText;
    if (operator === '<') return leftText < rightText;
    return leftText > rightText;
  }
  return truthy(resolveValue(text, input, record));
}

function sampleFieldValue(field: { id: string; label?: string; type: ModelFieldType; options?: string[] }): unknown {
  switch (field.type) {
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'date':
      return new Date().toISOString().slice(0, 10);
    case 'enum':
      return field.options?.[0] ?? 'default';
    case 'email':
      return `${field.id}@example.com`;
    case 'tel':
      return '+1 555 0142';
    case 'json':
      return {};
    case 'relation':
      return 'ref-1';
    default:
      return `Sample ${field.label ?? field.id}`.slice(0, 60);
  }
}

/** Deterministic sample input for a flow (used by the preview and generated tests). */
export function sampleFlowInput(flow: Flow, model: AppModel): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  (flow.input ?? []).forEach((field) => {
    input[field.id] = sampleFieldValue(field);
  });
  // If the flow reads/updates a specific entity and expects an id, use the first existing record.
  flow.steps.forEach((step) => {
    if (!step.entity) return;
    const records = model.entities.find((entity) => entity.id === step.entity) ? undefined : undefined;
    void records;
  });
  return input;
}

function nextId(state: ModelState, entityId: string): string {
  state.sequence += 1;
  return `${entityId}-${String(state.sequence).padStart(4, '0')}`;
}

function scopedRecords(state: ModelState, entity: Entity): ModelRecord[] {
  const list = state.records[entity.id] ?? [];
  return entity.tenantScoped ? list.filter((record) => !record.tenantId || record.tenantId === state.tenantId) : list;
}

function findTargetRecords(state: ModelState, entity: Entity, step: FlowStep, input: Record<string, unknown>): ModelRecord[] {
  const list = scopedRecords(state, entity);
  const idKey = Object.keys(input).find((key) => key === 'id' || key === `${entity.id.replace(/s$/, '')}_id` || key.endsWith('_id'));
  if (idKey && input[idKey] !== undefined) {
    const id = String(input[idKey]);
    const match = list.filter((record) => record.id === id || record.reference === id);
    if (match.length) return match;
  }
  if (step.when) {
    const match = list.filter((record) => evaluateWhen(step.when, input, record));
    if (match.length) return match;
  }
  return list.length ? [list[list.length - 1]] : [];
}

/** Execute one flow against the in-memory model state. Mutates `state`. */
export function runFlow(state: ModelState, flowId: string, rawInput: Record<string, unknown> = {}, options: FlowOptions = {}): FlowResult {
  const { model } = state;
  const flow = flowById(model, flowId);
  const events: ModelEvent[] = [];
  if (!flow) {
    return { ok: false, flowId, errors: {}, message: `Unknown flow: ${flowId}`, events };
  }
  if (!canRoleRunFlow(model, options.roleId, flowId)) {
    return { ok: false, flowId, errors: {}, message: `Role ${options.roleId} cannot run ${flowId}`, events };
  }
  if (options.tenantId) state.tenantId = options.tenantId;
  const now = options.now ?? Date.now();
  const input: Record<string, unknown> = {};
  (flow.input ?? []).forEach((field) => {
    input[field.id] = rawInput[field.id] ?? '';
  });
  Object.entries(rawInput).forEach(([key, value]) => {
    if (!(key in input)) input[key] = value;
  });

  const errors: Record<string, string> = {};
  (flow.input ?? []).forEach((field) => {
    if (field.required && !truthy(input[field.id])) errors[field.id] = `${field.label} is required.`;
  });
  if (Object.keys(errors).length) {
    return { ok: false, flowId, errors, message: 'Check the highlighted fields.', events };
  }

  let lastRecord: ModelRecord | undefined;
  let lastRecords: ModelRecord[] | undefined;
  let message = flow.output?.message;

  const push = (step: FlowStep, detail: string) => {
    const event: ModelEvent = { kind: step.op, target: step.target ?? step.entity ?? step.field, detail, at: now };
    state.events.push(event);
    events.push(event);
  };

  for (const step of flow.steps) {
    if (step.op === 'validate') {
      push(step, `Validated ${(step.fields ?? Object.keys(input)).join(', ') || 'input'}`);
      continue;
    }
    if (step.op === 'compute') {
      const value = resolveValue(step.value, input, lastRecord);
      if (step.field) input[step.field] = value;
      push(step, `${step.field ?? 'value'} = ${String(value ?? '')}`);
      continue;
    }
    if (step.op === 'read') {
      const entity = step.entity ? entityById(model, step.entity) : undefined;
      if (!entity) continue;
      const list = scopedRecords(state, entity).filter((record) => evaluateWhen(step.when, input, record));
      lastRecords = list;
      push(step, `Read ${list.length} ${entity.name}${list.length === 1 ? '' : 's'}`);
      continue;
    }
    if (step.op === 'create') {
      const entity = step.entity ? entityById(model, step.entity) : undefined;
      if (!entity) continue;
      const record: ModelRecord = {
        id: nextId(state, entity.id),
        createdAt: now,
        ...(entity.tenantScoped ? { tenantId: state.tenantId } : {}),
        ...Object.fromEntries(
          entity.fields.map((field) => {
            const provided = input[field.id];
            return [field.id, provided !== undefined && provided !== '' ? provided : field.required ? sampleFieldValue(field) : undefined];
          }),
        ),
      };
      if (entity.fields.some((field) => /reference/i.test(field.id))) record.reference = String(record.reference ?? record.id);
      state.records[entity.id] = [...(state.records[entity.id] ?? []), record];
      lastRecord = record;
      push(step, `Created ${entity.name} ${record.id}`);
      continue;
    }
    if (step.op === 'update') {
      const entity = step.entity ? entityById(model, step.entity) : undefined;
      if (!entity) continue;
      const targets = findTargetRecords(state, entity, step, input);
      targets.forEach((record) => {
        if (step.field) record[step.field] = resolveValue(step.value, input, record);
        record.updatedAt = now;
      });
      lastRecord = targets[targets.length - 1];
      push(step, `Updated ${targets.length} ${entity.name}${targets.length === 1 ? '' : 's'}${step.field ? ` · ${step.field}` : ''}`);
      continue;
    }
    if (step.op === 'delete') {
      const entity = step.entity ? entityById(model, step.entity) : undefined;
      if (!entity) continue;
      const targets = new Set(findTargetRecords(state, entity, step, input).map((record) => record.id));
      state.records[entity.id] = (state.records[entity.id] ?? []).filter((record) => !targets.has(record.id));
      push(step, `Deleted ${targets.size} ${entity.name}${targets.size === 1 ? '' : 's'}`);
      continue;
    }
    if (step.op === 'notify' || step.op === 'emit' || step.op === 'call') {
      const records = lastRecords ?? (lastRecord ? [lastRecord] : []);
      const applicable = step.when ? records.filter((record) => evaluateWhen(step.when, input, record)) : records;
      if (step.when && !records.length) {
        // Without records, evaluate against input.
        if (!evaluateWhen(step.when, input)) continue;
      }
      push(step, `${step.op} ${step.target ?? 'event'}${applicable.length ? ` · ${applicable.length} record${applicable.length === 1 ? '' : 's'}` : ''}`);
      continue;
    }
    if (step.op === 'wait') {
      push(step, step.note ?? 'wait');
      continue;
    }
  }

  if (!message && flow.output?.entity && lastRecord) message = `${lastRecord.id} saved`;
  return {
    ok: true,
    flowId,
    errors: {},
    ...(message ? { message } : {}),
    ...(lastRecord ? { record: lastRecord } : {}),
    ...(lastRecords ? { records: lastRecords } : {}),
    events,
  };
}

/** Run a job's flow (scheduled/event jobs triggered manually in preview/tests). */
export function runJob(state: ModelState, jobId: string, options: FlowOptions = {}): FlowResult {
  const job = state.model.jobs.find((entry) => entry.id === jobId);
  if (!job) return { ok: false, flowId: jobId, errors: {}, message: `Unknown job: ${jobId}`, events: [] };
  return runFlow(state, job.flow, {}, options);
}

/** Seed records for an entity so previews/tests have data (deterministic). */
export function seedEntity(state: ModelState, entityId: string, count = 3): ModelRecord[] {
  const entity = entityById(state.model, entityId);
  if (!entity) return [];
  const created: ModelRecord[] = [];
  for (let index = 0; index < count; index += 1) {
    const record: ModelRecord = {
      id: nextId(state, entity.id),
      createdAt: Date.now(),
      ...(entity.tenantScoped ? { tenantId: state.tenantId } : {}),
      ...Object.fromEntries(
        entity.fields.map((field) => {
          if (field.type === 'enum' && field.options?.length) {
            return [field.id, field.options[index % field.options.length]];
          }
          if (field.type === 'relation') return [field.id, `${field.relation?.entity ?? 'ref'}-${String(index + 1).padStart(4, '0')}`];
          if (field.type === 'number') return [field.id, index + 1];
          if (field.type === 'boolean') return [field.id, index % 2 === 0];
          if (field.type === 'date') return [field.id, new Date(Date.now() + index * 86400000).toISOString().slice(0, 10)];
          if (field.type === 'email') return [field.id, `user${index + 1}@example.com`];
          if (field.type === 'tel') return [field.id, `+1 555 010${index}`];
          return [field.id, `${field.label} ${index + 1}`];
        }),
      ),
    };
    state.records[entity.id] = [...(state.records[entity.id] ?? []), record];
    created.push(record);
  }
  return created;
}

/** Build a simple sample input for a flow using existing records for id fields. */
export function sampleInputForFlow(state: ModelState, flow: Flow): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  (flow.input ?? []).forEach((field) => {
    const isId = field.id === 'id' || field.id.endsWith('_id');
    if (isId) {
      const candidate = Object.values(state.records)
        .flat()
        .find((record) => record.id);
      input[field.id] = candidate?.id ?? 'missing-id';
      return;
    }
    input[field.id] = sampleFieldValue(field);
  });
  return input;
}

/** Human-readable model summary (for docs/tests). */
export function modelSummary(model: AppModel): string {
  return [
    `${model.entities.length} entities`,
    `${model.flows.length} flows`,
    `${model.views.length} views`,
    `${model.roles.length} roles`,
    `${model.jobs.length} jobs`,
  ].join(' · ');
}

export function describeFlow(flow: Flow): string {
  return flow.steps.map((step) => step.op).join(' → ');
}

export { sampleFlowInput as sampleFlowInputForTest };
export type { AppSpec, Job };
