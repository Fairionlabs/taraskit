import { useMemo } from 'react';
import { kindLabel } from '../data/config';
import { getBlockDetails } from '../lib/blockDetails';
import { highlightLine } from '../lib/highlight';
import type { AppSpec, BlockDef, BlockKey, OptionalMap, Sliders } from '../types';
import { BlockIcon, Icon } from './Icons';

interface InspectorProps {
  spec: AppSpec;
  block: BlockDef;
  sliders: Sliders;
  optional: OptionalMap;
  present: Set<BlockKey>;
  onClose: () => void;
  onOpenCode: () => void;
  onRemove: (key: BlockKey) => void;
}

export function Inspector({ spec, block, sliders, optional, present, onClose, onOpenCode, onRemove }: InspectorProps) {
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

        <section className="inspector-section">
          <h4>Generated block</h4>
          <pre className="code-snippet">
            <code>
              {block.code.split('\n').map((line, index) => (
                <span className="code-line" key={index}>
                  {highlightLine(line)}
                </span>
              ))}
            </code>
          </pre>
        </section>
      </div>

      <div className="inspector-actions">
        <button type="button" className="inspector-btn inspector-btn--primary" onClick={onOpenCode}>
          <Icon name="code" size={15} />
          View in program code
        </button>
        <button type="button" className="inspector-btn inspector-btn--danger" onClick={() => onRemove(block.id)}>
          <Icon name="x" size={15} />
          Remove block
        </button>
      </div>
    </aside>
  );
}
