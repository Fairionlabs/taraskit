import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import type { DesignTheme } from '../lib/designs';
import {
  canRoleRunFlow,
  cloneModelState,
  createModelState,
  entityById,
  flowById,
  runFlow,
  runJob,
  seedEntity,
  viewById,
  viewsForRole,
  type FlowResult,
  type ModelRecord,
  type ModelState,
} from '../lib/modelRuntime';
import type { AppModel, AppSpec, EventKind, Flow } from '../types';

interface ModelPreviewProps {
  spec: AppSpec;
  design: DesignTheme;
  model: AppModel;
  onEvent: (kind: EventKind, text: string) => void;
  mobile: boolean;
}

function modelStyle(design: DesignTheme): CSSProperties {
  return {
    '--mp-bg': design.bg,
    '--mp-card': design.card,
    '--mp-ink': design.ink,
    '--mp-accent': design.accent,
    '--mp-soft': design.soft,
    '--mp-muted': design.muted,
    '--mp-danger': design.danger,
    '--mp-display':
      design.display === 'serif'
        ? "'Fraunces Variable', Georgia, 'Times New Roman', serif"
        : "'Bricolage Grotesque Variable', 'DM Sans Variable', sans-serif",
    '--mp-mono': "'JetBrains Mono Variable', ui-monospace, monospace",
  } as CSSProperties;
}

function recordValue(record: ModelRecord, fieldId: string): string {
  const value = record[fieldId];
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
}

function recordLabel(record: ModelRecord): string {
  const candidate = Object.entries(record).find(
    ([key, value]) => !['id', 'reference', 'tenantId', 'createdAt', 'updatedAt'].includes(key) && typeof value === 'string' && value,
  );
  return candidate ? String(candidate[1]) : record.reference ?? record.id;
}

export function ModelPreview({ spec, design, model, onEvent, mobile }: ModelPreviewProps) {
  const [state, setState] = useState<ModelState>(() => {
    const initial = createModelState(model);
    model.entities.forEach((entity) => seedEntity(initial, entity.id, 3));
    return initial;
  });
  const [roleId, setRoleId] = useState<string>(() => model.roles[0]?.id ?? '');
  const visibleViews = useMemo(() => viewsForRole(model, roleId), [model, roleId]);
  const [viewId, setViewId] = useState<string>(() => visibleViews[0]?.id ?? model.views[0]?.id ?? '');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<FlowResult | null>(null);

  useEffect(() => {
    if (visibleViews.length && !visibleViews.some((view) => view.id === viewId)) {
      setViewId(visibleViews[0].id);
    }
  }, [visibleViews, viewId]);

  const view = viewById(model, viewId) ?? visibleViews[0] ?? model.views[0];
  const entity = view?.entity ? entityById(model, view.entity) : undefined;
  const records = useMemo(() => {
    if (!entity) return [];
    const list = state.records[entity.id] ?? [];
    return entity.tenantScoped ? list.filter((record) => !record.tenantId || record.tenantId === state.tenantId) : list;
  }, [state, entity]);
  const activeFlow: Flow | undefined = view?.actions?.length ? flowById(model, view.actions[0]) : model.flows[0];

  const run = (flowId: string, input: Record<string, unknown>, eventKind: EventKind = 'submit') => {
    const next = cloneModelState(state);
    const outcome = runFlow(next, flowId, input, { roleId: roleId || undefined });
    setState(next);
    setResult(outcome);
    setErrors(outcome.errors);
    setMessage(outcome.ok ? outcome.message ?? `${flowId} completed` : outcome.message ?? 'Request failed');
    if (outcome.ok) {
      onEvent(eventKind, `${flowId} → ${outcome.events.map((event) => event.kind).join(' → ')}`);
      if (outcome.record) onEvent('store', `stored ${outcome.record.id}`);
    } else {
      onEvent('warn', `${flowId} blocked: ${outcome.message ?? 'failed'}`);
    }
  };

  const submitForm = (event: FormEvent) => {
    event.preventDefault();
    if (!activeFlow) return;
    run(activeFlow.id, values);
  };

  const runRecordAction = (flow: Flow, record: ModelRecord) => {
    const input: Record<string, unknown> = {};
    (flow.input ?? []).forEach((field) => {
      if (field.id === 'id' || field.id.endsWith('_id')) {
        input[field.id] = record.id;
      } else if (record[field.id] !== undefined) {
        input[field.id] = record[field.id];
      } else {
        input[field.id] = '';
      }
    });
    run(flow.id, input);
  };

  const runModelJob = (jobId: string) => {
    const next = cloneModelState(state);
    const outcome = runJob(next, jobId, {});
    setState(next);
    setResult(outcome);
    setMessage(outcome.ok ? `Job ${jobId}: ${outcome.message ?? 'done'}` : outcome.message ?? 'Job failed');
    onEvent(outcome.ok ? 'io' : 'warn', `job ${jobId} → ${outcome.events.length} step${outcome.events.length === 1 ? '' : 's'}`);
  };

  const fields = view?.fields?.length ? view.fields : (entity?.fields.map((field) => field.id) ?? []);
  const roleActions = roleId ? model.roles.find((role) => role.id === roleId)?.actions : undefined;
  const viewActions = (view?.actions ?? []).filter((actionId) => canRoleRunFlow(model, roleId || undefined, actionId));
  const selectedRecord = records.find((record) => record.id === selectedRecordId) ?? records[0];

  const statusField = entity?.fields.find((field) => field.type === 'enum');
  const statusCounts = statusField
    ? (statusField.options ?? []).map((option) => ({
        option,
        count: records.filter((record) => String(record[statusField.id] ?? '') === option).length,
      }))
    : [];

  return (
    <div
      className={`model-preview site--layout-${design.layout}${mobile ? ' is-mobile' : ''}`}
      style={modelStyle(design)}
      data-testid="model-preview"
    >
      <header className="mp-bar">
        <div className="mp-brand">
          <span className="mp-mark" aria-hidden="true" />
          <div>
            <strong>{spec.title}</strong>
            <span>{model.entities.length} entities · {model.flows.length} flows · {model.views.length} views</span>
          </div>
        </div>
        <div className="mp-controls">
          {model.roles.length > 0 && (
            <label className="mp-control">
              <span>Role</span>
              <select
                aria-label="Preview role"
                value={roleId}
                onChange={(event) => {
                  setRoleId(event.target.value);
                  setSelectedRecordId(null);
                }}
              >
                {model.roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {model.entities.some((entry) => entry.tenantScoped) && (
            <label className="mp-control">
              <span>Tenant</span>
              <input
                aria-label="Preview tenant"
                value={state.tenantId}
                onChange={(event) => setState((previous) => ({ ...previous, tenantId: event.target.value || 'default' }))}
              />
            </label>
          )}
        </div>
      </header>

      <nav className="mp-views" aria-label="Views">
        {visibleViews.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === view?.id ? 'is-active' : ''}
            aria-pressed={entry.id === view?.id}
            onClick={() => {
              setViewId(entry.id);
              setMessage(null);
              setResult(null);
            }}
            data-model-view={entry.id}
          >
            {entry.label}
          </button>
        ))}
        {visibleViews.length === 0 && <span className="mp-empty">No views for this role.</span>}
      </nav>

      <main className="mp-body">
        {view && entity && (
          <section className={`mp-panel mp-panel--${view.kind}`}>
            <div className="mp-panel-head">
              <h2>{view.label}</h2>
              <span className="mp-kind">{view.kind}</span>
            </div>

            {view.kind === 'form' && activeFlow && (
              <form className="mp-form" onSubmit={submitForm} noValidate>
                {(activeFlow.input ?? []).map((field) => (
                  <label key={field.id} className={errors[field.id] ? 'has-error' : ''}>
                    <span>
                      {field.label}
                      {field.required ? ' *' : ''}
                    </span>
                    <input
                      name={field.id}
                      type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : 'text'}
                      value={values[field.id] ?? ''}
                      onChange={(event) => setValues((previous) => ({ ...previous, [field.id]: event.target.value }))}
                      aria-invalid={Boolean(errors[field.id])}
                    />
                    {errors[field.id] && <em>{errors[field.id]}</em>}
                  </label>
                ))}
                {viewActions
                  .filter((actionId) => actionId !== activeFlow.id)
                  .map((actionId) => {
                    const action = flowById(model, actionId);
                    return action ? (
                      <button
                        key={actionId}
                        type="button"
                        className="mp-btn mp-btn--ghost"
                        onClick={() => run(action.id, values)}
                      >
                        {action.label}
                      </button>
                    ) : null;
                  })}
                <button type="submit" className="mp-btn mp-btn--primary">
                  {activeFlow.label}
                </button>
              </form>
            )}

            {view.kind === 'list' && (
              <div className="mp-list">
                <div className="mp-row mp-row--head">
                  {fields.slice(0, 5).map((fieldId) => (
                    <span key={fieldId}>{entity.fields.find((field) => field.id === fieldId)?.label ?? fieldId}</span>
                  ))}
                  <span>Actions</span>
                </div>
                {records.map((record) => (
                  <div
                    className={`mp-row${selectedRecord?.id === record.id ? ' is-selected' : ''}`}
                    key={record.id}
                    onClick={() => setSelectedRecordId(record.id)}
                    data-model-record={record.id}
                  >
                    {fields.slice(0, 5).map((fieldId) => (
                      <span key={fieldId}>{recordValue(record, fieldId)}</span>
                    ))}
                    <span className="mp-row-actions">
                      {viewActions.map((actionId) => {
                        const flow = flowById(model, actionId);
                        if (!flow || !canRoleRunFlow(model, roleId || undefined, actionId)) return null;
                        if (roleActions?.length && !roleActions.includes(actionId)) return null;
                        return (
                          <button
                            key={actionId}
                            type="button"
                            className="mp-btn mp-btn--tiny"
                            onClick={(event) => {
                              event.stopPropagation();
                              runRecordAction(flow, record);
                            }}
                          >
                            {flow.label}
                          </button>
                        );
                      })}
                    </span>
                  </div>
                ))}
                {records.length === 0 && <p className="mp-empty">No {entity.name.toLowerCase()} records yet.</p>}
              </div>
            )}

            {view.kind === 'detail' && (
              <div className="mp-detail">
                {selectedRecord ? (
                  <>
                    <dl>
                      {entity.fields.map((field) => (
                        <div key={field.id}>
                          <dt>{field.label}</dt>
                          <dd>{recordValue(selectedRecord, field.id)}</dd>
                        </div>
                      ))}
                      <div>
                        <dt>ID</dt>
                        <dd>{selectedRecord.id}</dd>
                      </div>
                    </dl>
                    <div className="mp-detail-actions">
                      {viewActions.map((actionId) => {
                        const flow = flowById(model, actionId);
                        return flow ? (
                          <button
                            key={actionId}
                            type="button"
                            className="mp-btn mp-btn--primary"
                            onClick={() => runRecordAction(flow, selectedRecord)}
                          >
                            {flow.label}
                          </button>
                        ) : null;
                      })}
                    </div>
                  </>
                ) : (
                  <p className="mp-empty">Select a record from a list view.</p>
                )}
              </div>
            )}

            {view.kind === 'dashboard' && (
              <div className="mp-dashboard">
                {statusCounts.length > 0 && (
                  <div className="mp-stats">
                    {statusCounts.map((entry) => (
                      <div className="mp-stat" key={entry.option}>
                        <strong>{entry.count}</strong>
                        <span>{entry.option}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mp-recent">
                  <h3>{entity.name} records</h3>
                  <ul>
                    {records.slice(-5).map((record) => (
                      <li key={record.id}>
                        <span>{recordLabel(record)}</span>
                        <code>{record.id}</code>
                      </li>
                    ))}
                    {records.length === 0 && <li className="mp-empty">Nothing yet.</li>}
                  </ul>
                </div>
                {viewActions.length > 0 && (
                  <div className="mp-detail-actions">
                    {viewActions.map((actionId) => {
                      const flow = flowById(model, actionId);
                      return flow ? (
                        <button
                          key={actionId}
                          type="button"
                          className="mp-btn mp-btn--ghost"
                          onClick={() => setViewId(model.views.find((entry) => entry.actions?.includes(actionId))?.id ?? view.id)}
                        >
                          {flow.label}
                        </button>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            )}

            {message && (
              <p className={`mp-message${result && !result.ok ? ' is-error' : ''}`} role="status">
                {message}
              </p>
            )}
          </section>
        )}

        <aside className="mp-side">
          {model.jobs.length > 0 && (
            <section className="mp-card">
              <h3>Jobs</h3>
              {model.jobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  className="mp-btn mp-btn--ghost"
                  onClick={() => runModelJob(job.id)}
                  data-model-job={job.id}
                >
                  Run · {job.label}
                </button>
              ))}
            </section>
          )}
          <section className="mp-card">
            <h3>Runtime log</h3>
            <ul className="mp-log">
              {state.events.slice(-6).reverse().map((event, index) => (
                <li key={`${event.at}-${index}`}>
                  <code>{event.kind}</code>
                  <span>{event.detail}</span>
                </li>
              ))}
              {state.events.length === 0 && <li className="mp-empty">No actions yet — run a flow.</li>}
            </ul>
          </section>
        </aside>
      </main>
    </div>
  );
}
