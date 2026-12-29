import type { AppModel, AppSpec, Entity, EntityField, Flow, View } from '../types';

function snake(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return /^[a-z]/.test(clean) ? clean.slice(0, 48) : `f_${clean || 'field'}`.slice(0, 48);
}

export function emptyModel(): AppModel {
  return { entities: [], flows: [], views: [], roles: [], jobs: [], integrations: [] };
}

export function normalizeModel(value: unknown): AppModel {
  const raw = (value ?? {}) as Partial<AppModel>;
  const list = <T,>(input: unknown): T[] => (Array.isArray(input) ? (input as T[]) : []);
  return {
    entities: list<Entity>(raw.entities),
    flows: list<Flow>(raw.flows),
    views: list<View>(raw.views),
    roles: list(raw.roles),
    jobs: list(raw.jobs),
    integrations: list(raw.integrations),
  };
}

export function hasModel(model: AppModel | undefined): boolean {
  return Boolean(
    model &&
      (model.entities.length || model.flows.length || model.views.length || model.roles.length || model.jobs.length || model.integrations.length),
  );
}

/**
 * Deterministic adapter: a simple AppSpec (form over items) becomes an App Model.
 * Keeps existing simple apps (Monthwise, Kiln & Co.) working without hand-authoring a model.
 */
export function deriveModelFromAppSpec(spec: AppSpec): AppModel {
  const entityId = snake(spec.storage?.collection || 'records');
  const fields: EntityField[] = spec.fields.map((field) => ({
    id: snake(field.id),
    label: field.label,
    type:
      field.type === 'select'
        ? 'enum'
        : field.type === 'textarea'
          ? 'text'
          : (field.type as EntityField['type']),
    required: field.required,
    ...(field.type === 'select' && field.options?.length ? { options: field.options } : {}),
  }));
  const fieldIds = fields.map((field) => field.id);
  const flowId = snake(`submit_${entityId}`);
  const viewId = 'main';
  const roleId = 'public';
  const steps: Flow['steps'] = [
    { op: 'validate', fields: fieldIds, note: spec.processing?.summary || 'Check required fields' },
    ...(spec.processing?.priceFromItem ? [{ op: 'compute' as const, field: 'total', value: 'item.price' }] : []),
    { op: 'create', entity: entityId, note: spec.processing?.verb || 'Create record' },
    ...(spec.io?.outbound?.trim() ? [{ op: 'notify' as const, target: 'email', note: spec.io.outbound }] : []),
  ];
  return {
    entities: [
      {
        id: entityId,
        name: spec.storage?.label || entityId,
        fields,
        note: `Derived from AppSpec (${spec.storage?.unit ?? 'records'})`,
      },
    ],
    flows: [
      {
        id: flowId,
        label: spec.processing?.verb || 'Submit',
        description: spec.processing?.summary,
        input: spec.fields.map((field) => ({
          id: snake(field.id),
          label: field.label,
          type: field.type === 'select' ? 'enum' : field.type === 'textarea' ? 'text' : (field.type as Flow['input'] extends (infer T)[] | undefined ? T extends { type: infer U } ? U : never : never),
          required: field.required,
        })),
        steps,
        output: { entity: entityId, message: spec.successTitle },
      },
    ],
    views: [
      {
        id: viewId,
        label: spec.title || 'Main',
        kind: 'form',
        entity: entityId,
        fields: fieldIds,
        roles: [roleId],
        actions: [flowId],
      },
    ],
    roles: [{ id: roleId, name: 'Anyone', views: [viewId], actions: [flowId] }],
    jobs: [],
    integrations: spec.io?.outbound?.trim()
      ? [{ id: 'email', label: spec.io.outbound, provider: 'Email', envKey: 'RESEND_API_KEY' }]
      : [],
  };
}

/** Resolve the model to use: explicit model when present, otherwise derived from AppSpec. */
export function resolveModel(model: AppModel | undefined, spec: AppSpec): AppModel {
  return hasModel(model) ? model! : deriveModelFromAppSpec(spec);
}

/** Semantic checks for the App Model (shape validation lives in taraskit-schema). */
export function validateModel(model: AppModel): string[] {
  const errors: string[] = [];
  const entityIds = new Set<string>();
  model.entities.forEach((entity) => {
    if (entityIds.has(entity.id)) errors.push(`model: duplicate entity ${entity.id}`);
    entityIds.add(entity.id);
    const fieldIds = new Set<string>();
    entity.fields.forEach((field) => {
      if (fieldIds.has(field.id)) errors.push(`model: entity ${entity.id} has duplicate field ${field.id}`);
      fieldIds.add(field.id);
      if (field.type === 'relation' && (!field.relation || !model.entities.some((e) => e.id === field.relation!.entity))) {
        errors.push(`model: entity ${entity.id}.${field.id} relates to unknown entity ${field.relation?.entity ?? '(none)'}`);
      }
    });
  });
  const flowIds = new Set<string>();
  model.flows.forEach((flow) => {
    if (flowIds.has(flow.id)) errors.push(`model: duplicate flow ${flow.id}`);
    flowIds.add(flow.id);
    if (!flow.steps.length) errors.push(`model: flow ${flow.id} has no steps`);
    flow.steps.forEach((step, index) => {
      if (step.entity && !entityIds.has(step.entity)) {
        errors.push(`model: flow ${flow.id} step ${index + 1} references unknown entity ${step.entity}`);
      }
    });
  });
  const viewIds = new Set<string>();
  model.views.forEach((view) => {
    if (viewIds.has(view.id)) errors.push(`model: duplicate view ${view.id}`);
    viewIds.add(view.id);
    if (view.entity && !entityIds.has(view.entity)) errors.push(`model: view ${view.id} references unknown entity ${view.entity}`);
    (view.roles ?? []).forEach((roleId) => {
      if (!model.roles.some((role) => role.id === roleId)) errors.push(`model: view ${view.id} references unknown role ${roleId}`);
    });
    (view.actions ?? []).forEach((flowId) => {
      if (!flowIds.has(flowId)) errors.push(`model: view ${view.id} references unknown flow ${flowId}`);
    });
  });
  model.roles.forEach((role) => {
    (role.views ?? []).forEach((viewId) => {
      if (!viewIds.has(viewId)) errors.push(`model: role ${role.id} references unknown view ${viewId}`);
    });
    (role.actions ?? []).forEach((flowId) => {
      if (!flowIds.has(flowId)) errors.push(`model: role ${role.id} references unknown flow ${flowId}`);
    });
  });
  model.jobs.forEach((job) => {
    if (!flowIds.has(job.flow)) errors.push(`model: job ${job.id} references unknown flow ${job.flow}`);
  });
  model.integrations.forEach((integration) => {
    if (integration.flow && !flowIds.has(integration.flow)) {
      errors.push(`model: integration ${integration.id} references unknown flow ${integration.flow}`);
    }
  });
  return errors;
}
