import { useState, type CSSProperties, type FormEvent } from 'react';
import type { DesignTheme } from '../lib/designs';
import {
  displayMeta,
  formatMoney,
  initialValues,
  primaryItemField,
  processSubmission,
  type FormValues,
  type ProcessResult,
} from '../lib/runtime';
import type { AppSpec, BlockKey, EventKind, FieldSpec, ItemSpec, PrototypeSection } from '../types';
import { Icon, Motif } from './Icons';

interface PrototypeAppProps {
  spec: AppSpec;
  design: DesignTheme;
  present: Set<BlockKey>;
  onEvent: (kind: EventKind, text: string) => void;
  mobile: boolean;
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function boardWinner(cells: string[]): string | null {
  for (const [a, b, c] of WIN_LINES) {
    if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) return cells[a];
  }
  return cells.every(Boolean) ? 'draw' : null;
}

export function PrototypeApp({ spec, design, present, onEvent, mobile }: PrototypeAppProps) {
  const blueprint = design.prototype;
  const [cells, setCells] = useState<string[]>(() => Array(9).fill(''));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [modeId, setModeId] = useState<string>(() => spec.items[0]?.id ?? '');
  const [selectedItemId, setSelectedItemId] = useState<string>(() => spec.items[0]?.id ?? '');
  const [values, setValues] = useState<FormValues>(() => initialValues(spec));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [activeTab, setActiveTab] = useState<string>('');

  const hasUi = present.has('ui');
  const hasIo = present.has('io');
  const hasProcessing = present.has('processing');
  const hasStorage = present.has('storage');
  const hasCache = present.has('cache');
  const itemField = primaryItemField(spec);

  const style = {
    '--site-bg': design.bg,
    '--site-card': design.card,
    '--site-ink': design.ink,
    '--site-accent': design.accent,
    '--site-soft': design.soft,
    '--site-muted': design.muted,
    '--site-danger': design.danger,
    '--site-display':
      design.display === 'serif'
        ? "'Fraunces Variable', Georgia, 'Times New Roman', serif"
        : "'Bricolage Grotesque Variable', 'DM Sans Variable', sans-serif",
    '--site-body': "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
    '--site-mono': "'JetBrains Mono Variable', ui-monospace, monospace",
  } as CSSProperties;

  const rootClass = [
    'site',
    'proto-site',
    `site--layout-${design.layout}`,
    `site--radius-${design.radius}`,
    `site--density-${design.density ?? 'airy'}`,
    design.dark ? 'site--dark' : '',
    mobile ? 'site--mobile' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (!blueprint) return null;

  const winner = boardWinner(cells);
  const selectedMode = spec.items.find((entry) => entry.id === modeId);
  const activeSectionTab = activeTab || blueprint.sections.find((section) => section.kind === 'tabs')?.items?.[0]?.label || '';

  const selectMode = (id: string) => {
    setModeId(id);
    setSelectedItemId(id);
    const item = spec.items.find((entry) => entry.id === id);
    if (item && itemField) {
      setValues((previous) => ({ ...previous, [itemField.id]: item.title }));
    }
  };

  const playCell = (index: number) => {
    if (winner || cells[index]) return;
    const next = [...cells];
    next[index] = turn;
    setCells(next);
    const nextWinner = boardWinner(next);
    if (nextWinner) onEvent('submit', nextWinner === 'draw' ? 'board drawn' : `board won by ${nextWinner}`);
    else setTurn(turn === 'X' ? 'O' : 'X');
  };

  const resetBoard = () => {
    setCells(Array(9).fill(''));
    setTurn('X');
  };

  const updateField = (field: FieldSpec, value: string) => {
    setValues((previous) => ({ ...previous, [field.id]: value }));
    if (errors[field.id]) {
      setErrors((previous) => {
        const next = { ...previous };
        delete next[field.id];
        return next;
      });
    }
    if (field.id === itemField?.id) {
      const match = spec.items.find((entry) => entry.title === value);
      if (match) {
        setSelectedItemId(match.id);
        setModeId(match.id);
      }
    }
    setGeneralError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const response = processSubmission(spec, values, spec.items, {
      seed: Date.now(),
      chosenItemId: selectedItemId,
      active: { processing: hasProcessing, storage: hasStorage, io: hasIo, ui: hasUi },
    });
    if (!response.ok) {
      setErrors(response.errors);
      setGeneralError(response.generalError ?? null);
      onEvent('warn', response.generalError ?? 'submit blocked · check the fields');
      return;
    }
    setErrors({});
    setGeneralError(null);
    setResult(response);
    const record = response.record;
    if (record) onEvent('submit', `submit → ${record.reference} · ${record.itemTitle}`);
    if (response.stored) onEvent('store', `stored in ${spec.storage.collection}`);
  };

  const startAnother = () => {
    setResult(null);
    setValues(initialValues(spec));
    setErrors({});
    setGeneralError(null);
  };

  const renderField = (field: FieldSpec) => {
    const id = `prototype-field-${field.id}`;
    const error = errors[field.id];
    const value = values[field.id] ?? '';
    return (
      <div className={`site-field${error ? ' has-error' : ''}`} key={field.id}>
        <label htmlFor={id}>
          {field.label}
          {field.required ? <span className="site-req"> *</span> : <span className="site-opt"> optional</span>}
        </label>
        {field.type === 'select' ? (
          <select
            id={id}
            value={value}
            onChange={(event) => updateField(field, event.target.value)}
            aria-invalid={error ? true : undefined}
          >
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        ) : field.type === 'textarea' ? (
          <textarea
            id={id}
            rows={2}
            value={value}
            placeholder={field.placeholder}
            onChange={(event) => updateField(field, event.target.value)}
            aria-invalid={error ? true : undefined}
          />
        ) : (
          <input
            id={id}
            type={field.type === 'tel' ? 'tel' : field.type}
            value={value}
            placeholder={field.placeholder}
            onChange={(event) => updateField(field, event.target.value)}
            aria-invalid={error ? true : undefined}
            autoComplete={field.type === 'email' ? 'email' : field.type === 'tel' ? 'tel' : 'off'}
          />
        )}
        {error && (
          <span className="site-error" role="alert">
            {error}
          </span>
        )}
      </div>
    );
  };

  const renderForm = (section: PrototypeSection) => {
    const fields = section.fieldIds?.length
      ? spec.fields.filter((field) => section.fieldIds?.includes(field.id))
      : spec.fields;
    return (
      <section className="site-form-card proto-form-card" aria-label={section.title ?? spec.formTitle}>
        <h3>{section.title ?? spec.formTitle}</h3>
        {section.copy && <p className="proto-copy">{section.copy}</p>}
        <form onSubmit={handleSubmit} noValidate>
          {fields.map(renderField)}
          {generalError && (
            <p className="site-form-error" role="alert">
              <Icon name="warn" size={14} /> {generalError}
            </p>
          )}
          <button type="submit" className="site-btn site-btn--primary site-submit">
            {section.actionLabel ?? spec.submitLabel}
            <Icon name="arrow-right" size={15} />
          </button>
          {hasIo && <p className="site-form-note">{spec.io.outbound}</p>}
        </form>
      </section>
    );
  };

  const renderBoard = (section: PrototypeSection) => {
    const status = winner === 'draw' ? 'Draw' : winner ? `${winner} wins` : `${turn} to play`;
    return (
      <section className="proto-board-card" aria-label={section.title ?? 'Board'}>
        <div className="proto-section-head">
          <div>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
          </div>
          <button type="button" className="site-link-btn" onClick={resetBoard}>
            Reset
          </button>
        </div>
        {spec.items.length > 0 && (
          <div className="proto-mode-row" role="group" aria-label="Modes">
            {spec.items.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`proto-mode${item.id === modeId ? ' is-active' : ''}`}
                aria-pressed={item.id === modeId}
                onClick={() => selectMode(item.id)}
              >
                {item.title}
              </button>
            ))}
          </div>
        )}
        <div className="proto-board" role="grid" aria-label="Interactive game board">
          {cells.map((cell, index) => (
            <button
              key={index}
              type="button"
              role="gridcell"
              className={`proto-cell${cell ? ' is-filled' : ''}${cell === 'X' ? ' is-x' : ''}${cell === 'O' ? ' is-o' : ''}`}
              onClick={() => playCell(index)}
              aria-label={`Cell ${index + 1}${cell ? `: ${cell}` : ''}`}
              disabled={Boolean(winner || cell)}
            >
              {cell}
            </button>
          ))}
        </div>
        <div className="proto-board-foot">
          <span className="proto-status">{status}</span>
          {selectedMode && <span className="site-pill">{selectedMode.title}</span>}
          {hasStorage && <span className="site-count">{spec.storage.label}</span>}
        </div>
      </section>
    );
  };

  const renderCards = (section: PrototypeSection) => {
    const items: ItemSpec[] = spec.items.length
      ? spec.items
      : (section.items ?? []).map((item, index) => ({
          id: `proto-${index}`,
          title: item.label,
          subtitle: item.value ?? '',
          meta: item.hint ?? '',
        }));
    return (
      <section className="site-catalog proto-catalog" aria-label={section.title ?? spec.itemsLabel}>
        <div className="site-catalog-head">
          <h2>{section.title ?? spec.itemsLabel}</h2>
          <div className="site-catalog-meta">
            {hasStorage && (
              <span className="site-count">
                {spec.storage.seedCount} {spec.storage.label}
              </span>
            )}
            {hasCache && <span className="site-pill">edge cached</span>}
          </div>
        </div>
        {section.copy && <p className="proto-copy">{section.copy}</p>}
        <div className="site-items">
          {items.map((entry) => {
            const isSelected = selectedItemId === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                className={`site-item${isSelected ? ' is-selected' : ''}`}
                aria-pressed={isSelected}
                onClick={() => selectMode(entry.id)}
              >
                <span className="site-item-main">
                  <span className="site-item-title-row">
                    <span className="site-item-title">{entry.title}</span>
                    {entry.badge && <span className="site-item-badge">{entry.badge}</span>}
                  </span>
                  <span className="site-item-sub">{entry.subtitle}</span>
                  {entry.detail && <span className="site-item-detail">{entry.detail}</span>}
                  <span className="site-item-meta">{displayMeta(entry)}</span>
                </span>
                <span className="site-item-side">
                  {entry.price !== undefined && <span className="site-item-price">{formatMoney(entry.price)}</span>}
                  {entry.capacity !== undefined && (
                    <span className="site-item-cap">
                      {entry.capacity} {spec.storage.unit} left
                    </span>
                  )}
                  <span className="site-item-radio" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const renderSection = (section: PrototypeSection) => {
    switch (section.kind) {
      case 'hero':
        return null;
      case 'board':
        return renderBoard(section);
      case 'cards':
      case 'list':
        return renderCards(section);
      case 'form':
        return renderForm(section);
      case 'stats':
        return (
          <section className="proto-info-card" aria-label={section.title ?? 'Stats'}>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
            <div className="proto-stats">
              {(section.items ?? []).map((item) => (
                <div className="proto-stat" key={item.label}>
                  <strong>{item.value ?? '—'}</strong>
                  <span>{item.label}</span>
                  {item.hint && <small>{item.hint}</small>}
                </div>
              ))}
            </div>
          </section>
        );
      case 'steps':
        return (
          <section className="proto-info-card" aria-label={section.title ?? 'Steps'}>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
            <ol className="proto-steps">
              {(section.items ?? []).map((item) => (
                <li key={item.label}>
                  <strong>{item.label}</strong>
                  {item.hint && <span>{item.hint}</span>}
                </li>
              ))}
            </ol>
          </section>
        );
      case 'tabs': {
        const items = section.items ?? [];
        const current = items.find((item) => item.label === activeSectionTab) ?? items[0];
        return (
          <section className="proto-info-card" aria-label={section.title ?? 'Tabs'}>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
            <div className="proto-tabs" role="tablist">
              {items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="tab"
                  className={item.label === current?.label ? 'is-active' : ''}
                  aria-selected={item.label === current?.label}
                  onClick={() => setActiveTab(item.label)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {current && (
              <p className="proto-tab-panel">
                {current.value && <strong>{current.value}</strong>}
                {current.hint}
              </p>
            )}
          </section>
        );
      }
      case 'text':
        return (
          <section className="proto-info-card" aria-label={section.title ?? 'Text'}>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
          </section>
        );
      case 'result':
        return (
          <section className="proto-info-card" aria-label={section.title ?? 'Output'}>
            {section.title && <h3>{section.title}</h3>}
            {section.copy && <p className="proto-copy">{section.copy}</p>}
            <p className="proto-copy">{result?.confirmation?.body ?? spec.successBody}</p>
          </section>
        );
      default:
        return null;
    }
  };

  const hasHeroSection = blueprint.sections.some((section) => section.kind === 'hero');
  const contentSections = blueprint.sections.filter((section) => section.kind !== 'hero');

  return (
    <div className={rootClass} style={style} data-testid="preview-app" data-design={design.id} data-prototype={blueprint.primaryKind}>
      <header className="site-nav">
        <div className="site-brand">
          <span className="site-brand-mark" aria-hidden="true" />
          <span>{spec.title}</span>
        </div>
        <span className="site-nav-note">{spec.tags.slice(0, 2).join(' · ')}</span>
      </header>

      {(hasHeroSection || !contentSections.length) && (
        <section className="site-hero proto-hero">
          <div className="site-hero-copy">
            <span className="site-kicker">{spec.kicker}</span>
            <h1>{spec.headline}</h1>
            <p>{spec.description}</p>
            <span className="site-cta proto-cta-note">
              {spec.ctaLabel}
              <Icon name="arrow-right" size={14} />
            </span>
          </div>
          <Motif name={spec.motif} className="site-hero-motif" />
        </section>
      )}

      {result ? (
        <div className="site-success">
          <div className="site-success-card">
            <span className="site-success-mark" aria-hidden="true">
              <Motif name={spec.motif} />
            </span>
            <span className="site-kicker">
              {result.record?.reference} · {spec.output.label}
            </span>
            <h2>{result.confirmation?.title ?? spec.successTitle}</h2>
            <p className="site-success-body">{result.confirmation?.body ?? spec.successBody}</p>
            <dl className="site-success-grid">
              <div>
                <dt>Option</dt>
                <dd>{result.record?.itemTitle}</dd>
              </div>
              <div>
                <dt>Reference</dt>
                <dd className="site-mono">{result.record?.reference}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{result.stored ? 'Saved' : 'Not saved'}</dd>
              </div>
            </dl>
            <div className="site-success-actions">
              <button type="button" className="site-btn site-btn--primary" onClick={startAnother}>
                Start another
                <Icon name="arrow-right" size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <main className={`proto-body proto-body--${design.layout}`}>
          {contentSections.map((section) => (
            <div className={`proto-section proto-section--${section.kind}`} key={section.id}>
              {renderSection(section)}
            </div>
          ))}
        </main>
      )}
    </div>
  );
}
