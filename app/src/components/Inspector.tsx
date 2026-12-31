import { useMemo, useState } from 'react';
import { kindLabel } from '../data/config';
import { getBlockDetails } from '../lib/blockDetails';
import { highlightLine } from '../lib/highlight';
import { runtimeConfigKeys } from '../lib/strategy';
import type { CodeBlockLocation } from '../lib/code';
import type { AppSpec, BlockConnection, BlockDef, BlockKey, OptionalMap, Sliders } from '../types';
import { BlockIcon, Icon } from './Icons';

interface InspectorProps {
  spec: AppSpec;
  block: BlockDef;
  sliders: Sliders;
  optional: OptionalMap;
  present: Set<BlockKey>;
  onClose: () => void;
  onOpenCode: () => void;
  onOpenBlueprint?: () => void;
  onRemove: (key: BlockKey) => void;
  onUpdateRuntime?: (patch: { runtime?: string; hosting?: string }) => void;
  connections?: BlockConnection[];
  childCount?: number;
  codeStatus?: import('../lib/code').CodeStatus;
  codeLocations?: CodeBlockLocation[];
}

const RUNTIME_OPTIONS: Record<string, { runtime: string[]; hosting: string[] }> = {
  interface: { runtime: ['React', 'Static HTML', 'Vue'], hosting: ['Cloudflare Pages', 'Vercel', 'Netlify'] },
  processor: { runtime: ['Node.js', 'Bun', 'Deno'], hosting: ['Cloudflare Workers', 'Cloudflare Containers', 'Node server'] },
  store: { runtime: ['PostgreSQL', 'SQLite', 'MySQL'], hosting: ['External provider', 'Cloudflare D1', 'Self-hosted'] },
  dependency: { runtime: ['TypeScript', 'JavaScript'], hosting: ['npm library', 'internal workspace package'] },
};

const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;

export function Inspector({
  spec,
  block,
  sliders,
  optional,
  present,
  onClose,
  onOpenCode,
  onOpenBlueprint,
  onRemove,
  onUpdateRuntime,
  connections = [],
  childCount = 0,
  codeStatus = 'none',
  codeLocations = [],
}: InspectorProps) {
  const [blueprintOpen, setBlueprintOpen] = useState(true);
  const codeAvailable = codeStatus === 'ready' || codeStatus === 'stale';
  const details = useMemo(
    () => getBlockDetails(spec, block, sliders, optional, present),
    [spec, block, sliders, optional, present],
  );
  const inPorts = block.ports.filter((port) => port.direction === 'in');
  const outPorts = block.ports.filter((port) => port.direction === 'out');

  return (
    <aside className="inspector" aria-label={`${block.name} block inspector`}>
      <div className="inspector-head">
        <div className="inspector-eyebrow">
          <span className={`cat-dot cat-${block.id}`} aria-hidden="true" />
          {kindLabel(block.kind)}
          {block.audience ? ` · ${block.audience}` : ''} block
          {block.optional && <span className="inspector-optional">optional</span>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
          <Icon name="x" size={17} />
        </button>
      </div>

      <div className="inspector-title-row">
        <span className={`inspector-icon cat-${block.id}`}>
          <BlockIcon blockKey={block.id} size={20} />
        </span>
        <div className="inspector-title-text">
          <h3>{block.name}</h3>
          <code className="inspector-sig">{block.signature}</code>
        </div>
      </div>

      <p className="inspector-summary">{details.summary}</p>

      <div className="tag-row">
        {block.tags.map((tag) => (
          <span className="tag" key={tag}>
            {tag}
          </span>
        ))}
      </div>

      <div className="inspector-scroll">
        {(block.runtime || block.hosting || block.runtimeSource) && (
          <section className="inspector-section inspector-system" data-testid="inspector-system">
            <h4>
              Runtime{' '}
              <span>{block.runtimeSource === 'developer' ? 'developer' : 'recommended'}</span>
            </h4>
            {onUpdateRuntime ? (
              <div className="runtime-controls">
                <label>
                  <span>Runtime</span>
                  <select
                    value={block.runtime ?? ''}
                    onChange={(event) => onUpdateRuntime({ runtime: event.target.value })}
                    data-testid="runtime-select"
                  >
                    {[block.runtime, block.recommendedRuntime, ...(RUNTIME_OPTIONS[block.kind]?.runtime ?? [])]
                      .filter((value, index, list): value is string => Boolean(value) && list.indexOf(value) === index)
                      .map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  <span>Hosting</span>
                  <select
                    value={block.hosting ?? ''}
                    onChange={(event) => onUpdateRuntime({ hosting: event.target.value })}
                    data-testid="hosting-select"
                  >
                    {[block.hosting, block.recommendedHosting, ...(RUNTIME_OPTIONS[block.kind]?.hosting ?? [])]
                      .filter((value, index, list): value is string => Boolean(value) && list.indexOf(value) === index)
                      .map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                  </select>
                </label>
                {block.recommendedRuntime || block.recommendedHosting ? (
                  <p className="runtime-note">
                    Recommended from the Tuning bench: {[block.recommendedRuntime, block.recommendedHosting].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="runtime-note">{[block.runtime, block.hosting].filter(Boolean).join(' · ')}</p>
            )}
            {runtimeConfigKeys(block).length > 0 && (
              <p className="runtime-note">
                Config keys: <code>{runtimeConfigKeys(block).join(', ')}</code>
              </p>
            )}
          </section>
        )}

        {block.entities?.length ? (
          <section className="inspector-section" data-testid="inspector-model">
            <h4>
              Entities <span>{block.entities.length}</span>
            </h4>
            <ul className="system-rule-list">
              {block.entities.map((entity) => (
                <li key={entity.id}>
                  <strong>{entity.name}</strong> <code>{entity.id}</code>
                  <div className="model-field-list">
                    {entity.fields.map((field) => (
                      <span className="model-field" key={field.id}>
                        {field.id}: {field.type}
                        {field.relation ? `→${field.relation.entity}` : ''}
                        {field.required ? '!' : ''}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.flows?.length ? (
          <section className="inspector-section" data-testid="inspector-model">
            <h4>
              Flows <span>{block.flows.length}</span>
            </h4>
            <ul className="system-rule-list">
              {block.flows.map((flow) => (
                <li key={flow.id}>
                  <strong>{flow.label}</strong> <code>{flow.id}</code>
                  <div className="model-field-list">
                    {flow.steps.map((step, index) => (
                      <span className="model-field" key={`${flow.id}-${index}`}>
                        {step.op}
                        {step.entity ? ` ${step.entity}` : ''}
                        {step.field ? ` ${step.field}` : ''}
                        {step.target ? ` ${step.target}` : ''}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.views?.length ? (
          <section className="inspector-section" data-testid="inspector-model">
            <h4>
              Views <span>{block.views.length}</span>
            </h4>
            <ul className="system-rule-list">
              {block.views.map((view) => (
                <li key={view.id}>
                  <strong>{view.label}</strong> <code>{view.id}</code> · {view.kind}
                  {view.entity ? ` · on ${view.entity}` : ''}
                  {view.roles?.length ? ` · roles ${view.roles.join(', ')}` : ''}
                  {view.actions?.length ? ` · actions ${view.actions.join(', ')}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.roles?.length ? (
          <section className="inspector-section" data-testid="inspector-model">
            <h4>
              Roles <span>{block.roles.length}</span>
            </h4>
            <ul className="system-rule-list">
              {block.roles.map((role) => (
                <li key={role.id}>
                  <strong>{role.name}</strong> <code>{role.id}</code>
                  {role.views?.length ? ` · views ${role.views.join(', ')}` : ''}
                  {role.actions?.length ? ` · actions ${role.actions.join(', ')}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.jobs?.length ? (
          <section className="inspector-section" data-testid="inspector-model">
            <h4>
              Jobs <span>{block.jobs.length}</span>
            </h4>
            <ul className="system-rule-list">
              {block.jobs.map((job) => (
                <li key={job.id}>
                  <strong>{job.label}</strong> <code>{job.id}</code> · {job.trigger}
                  {job.schedule ? ` ${job.schedule}` : ''}
                  {job.event ? ` ${job.event}` : ''} → {job.flow}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.owns?.length ? (
          <section className="inspector-section">
            <h4>Owns</h4>
            <div className="tag-row">
              {block.owns.map((entry) => (
                <span className="tag" key={entry}>
                  {entry}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {block.rules?.length ? (
          <section className="inspector-section">
            <h4>Rules</h4>
            <ul className="system-rule-list">
              {block.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {block.contracts?.length ? (
          <section className="inspector-section">
            <h4>Contracts</h4>
            <dl className="detail-list">
              {block.contracts.flatMap((contract) => [
                ...(contract.input ? [{ label: `${contract.name} in`, value: contract.input }] : []),
                ...(contract.output ? [{ label: `${contract.name} out`, value: contract.output }] : []),
                ...(contract.behavior ? [{ label: `${contract.name} expects`, value: contract.behavior }] : []),
                ...(!contract.input && !contract.output && !contract.behavior ? [{ label: contract.name, value: '—' }] : []),
              ]).map((row, index) => (
                <div className="detail-row" key={`${row.label}-${index}`}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {(() => {
          const related = connections.filter(
            (entry) => rootOf(entry.from) === block.id || rootOf(entry.to) === block.id,
          );
          if (!related.length) return null;
          return (
            <section className="inspector-section">
              <h4>
                Connections <span>{related.length}</span>
              </h4>
              <ul className="system-rule-list">
                {related.map((entry) => (
                  <li key={`${entry.from}-${entry.to}-${entry.protocol ?? ''}`}>
                    <code>{entry.from}</code> → <code>{entry.to}</code>
                    {entry.protocol ? ` · ${entry.protocol}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          );
        })()}

        {block.appliesTo?.length ? (
          <section className="inspector-section">
            <h4>Applies to</h4>
            <div className="tag-row">
              {block.appliesTo.map((entry) => (
                <span className="tag" key={entry}>
                  {entry}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {block.parent || childCount > 0 ? (
          <section className="inspector-section">
            <h4>Composition</h4>
            <p className="runtime-note">
              {block.parent ? `Part of ${block.parent}` : 'Top-level block'}
              {childCount > 0 ? ` · ${childCount} block${childCount === 1 ? '' : 's'} inside` : ''}
            </p>
          </section>
        ) : null}

        <section className="inspector-section">
          <h4>
            Components inside <span>{details.rows.length}</span>
          </h4>
          <dl className="detail-list">
            {details.rows.map((row, index) => (
              <div className="detail-row" key={`${row.label}-${index}`}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {details.schema && (
          <section className="inspector-section">
            <h4>
              Data schema <span>{details.schema.length}</span>
            </h4>
            <div className="schema-table">
              <div className="schema-row schema-row--head">
                <span>Column</span>
                <span>Type</span>
                <span>Note</span>
              </div>
              {details.schema.map((column) => (
                <div className="schema-row" key={column.column}>
                  <span className="schema-column">{column.column}</span>
                  <span className="schema-type">{column.type}</span>
                  <span className="schema-note">{column.note}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="inspector-section">
          <h4>
            Ports <span>{block.ports.length}</span>
          </h4>
          <div className="port-grid">
            <div>
              <span className="contract-label">In</span>
              <ul>
                {inPorts.length === 0 && <li className="port-none">—</li>}
                {inPorts.map((port) => (
                  <li key={port.name}>
                    <span className="port-line">
                      <span className="port-arrow port-arrow--in" aria-hidden="true">↓</span>
                      <strong>{port.name}</strong>
                      <code>{port.type}</code>
                    </span>
                    <span className="port-meta">
                      {port.boundary === 'external' ? `${port.audience ?? 'external'} · ${port.channel ?? 'external'}` : 'internal'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <span className="contract-label">Out</span>
              <ul>
                {outPorts.length === 0 && <li className="port-none">—</li>}
                {outPorts.map((port) => (
                  <li key={port.name}>
                    <span className="port-line">
                      <span className="port-arrow port-arrow--out" aria-hidden="true">↑</span>
                      <strong>{port.name}</strong>
                      <code>{port.type}</code>
                    </span>
                    <span className="port-meta">
                      {port.boundary === 'external' ? `${port.audience ?? 'external'} · ${port.channel ?? 'external'}` : 'internal'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className={`inspector-section inspector-section--collapsible${blueprintOpen ? ' is-open' : ''}`}>
          <button
            type="button"
            className="inspector-collapse-head"
            aria-expanded={blueprintOpen}
            aria-controls="inspector-blueprint-code"
            onClick={() => setBlueprintOpen((open) => !open)}
          >
            <Icon name={blueprintOpen ? 'chevron-down' : 'chevron-right'} size={12} />
            <h4>Blueprint block</h4>
          </button>
          {blueprintOpen && (
            <pre className="code-snippet" id="inspector-blueprint-code">
              <code>
                {block.code.split('\n').map((line, index) => (
                  <span className="code-line" key={index}>
                    {highlightLine(line)}
                  </span>
                ))}
              </code>
            </pre>
          )}
        </section>

        {codeAvailable && codeLocations.length > 0 && (
          <div className="inspector-code-files" data-testid="inspector-code-files">
            <span className="inspector-code-files-label">
              Code lives in{codeStatus === 'stale' ? ' · last generated' : ''}
            </span>
            {codeLocations.map((location) => (
              <span className="inspector-code-file" key={`${location.file}:${location.start}:${location.end}`}>
                <code>{location.file}</code>
                <span>
                  {location.start}–{location.end}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="inspector-actions">
        <button
          type="button"
          className="inspector-btn inspector-btn--primary"
          disabled={!codeAvailable}
          onClick={onOpenCode}
          title={
            codeAvailable
              ? codeStatus === 'stale'
                ? 'Code not aligned — open the last generated app code for this block'
                : codeLocations.length
                  ? codeLocations.map((location) => `${location.file}:${location.start}–${location.end}`).join(' · ')
                  : 'Open generated app code'
              : 'No app code yet — run /code in AI Co-op'
          }
        >
          <Icon name="code" size={15} />
          View code
        </button>
        <button
          type="button"
          className="inspector-btn"
          onClick={onOpenBlueprint ?? onOpenCode}
          title="Open this block in the blueprint (taraskit.tsr)"
        >
          <Icon name="layers" size={15} />
          View in blueprint
        </button>
        <button type="button" className="inspector-btn inspector-btn--danger" onClick={() => onRemove(block.id)}>
          <Icon name="x" size={15} />
          Remove block
        </button>
      </div>
    </aside>
  );
}
