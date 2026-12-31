import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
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
import { isRichModel } from '../lib/modelRuntime';
import type { AppModel, AppSpec, BlockKey, EventKind, FieldSpec, ItemSpec, Sliders } from '../types';
import { Icon, Motif } from './Icons';
import { PrototypeApp } from './PrototypeApp';
import { ModelPreview } from './ModelPreview';

interface PreviewAppProps {
  spec: AppSpec;
  design: DesignTheme;
  sliders: Sliders;
  present: Set<BlockKey>;
  onEvent: (kind: EventKind, text: string) => void;
  mobile: boolean;
  /** Resolved App Model; complex models render the multi-view model preview. */
  model?: AppModel;
}

function unitLabel(unit: string, count: number): string {
  if (count === 1 && /s$/i.test(unit) && !/ss$/i.test(unit)) return unit.slice(0, -1);
  return unit;
}

export function PreviewApp({ spec, design, sliders, present, onEvent, mobile, model }: PreviewAppProps) {
  const [items, setItems] = useState<ItemSpec[]>(() => spec.items.map((entry) => ({ ...entry })));
  const [values, setValues] = useState<FormValues>(() => initialValues(spec));
  const [selectedItemId, setSelectedItemId] = useState<string>(() => {
    const initial = initialValues(spec);
    const field = primaryItemField(spec);
    const selectedTitle = field ? initial[field.id] : undefined;
    return spec.items.find((entry) => entry.title === selectedTitle)?.id ?? spec.items[0]?.id ?? '';
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [authPassed, setAuthPassed] = useState<boolean>(() => !present.has('auth'));
  const [authEmail, setAuthEmail] = useState('maya@example.com');
  const [liveCount, setLiveCount] = useState(3);
  const [storedCount, setStoredCount] = useState(spec.storage.seedCount);
  const formRef = useRef<HTMLDivElement>(null);

  const hasAuth = present.has('auth');
  const hasSearch = present.has('search');
  const hasRealtime = present.has('realtime');
  const hasCache = present.has('cache');
  const hasQueue = present.has('queue');
  const hasRateLimit = present.has('ratelimit');
  const hasTelemetry = present.has('telemetry');
  const hasStorage = present.has('storage');
  const hasUi = present.has('ui');
  const hasIo = present.has('io');
  const hasProcessing = present.has('processing');
  const itemField = primaryItemField(spec);

  useEffect(() => {
    if (!hasRealtime) return undefined;
    const timer = window.setInterval(() => {
      setLiveCount((count) => (count >= 5 ? 3 : count + 1));
    }, 5200);
    return () => window.clearInterval(timer);
  }, [hasRealtime]);

  // An agent-authored project prototype mirrors the real app UI — show it first.
  // Generic ModelPreview is the fallback for rich models without an authored prototype.
  if (design.prototype) {
    return <PrototypeApp spec={spec} design={design} present={present} onEvent={onEvent} mobile={mobile} />;
  }

  // Complex App Models get the multi-view, role-aware model preview.
  if (isRichModel(model)) {
    return <ModelPreview spec={spec} design={design} model={model!} onEvent={onEvent} mobile={mobile} />;
  }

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
    `site--layout-${design.layout}`,
    `site--radius-${design.radius}`,
    `site--density-${design.density ?? 'airy'}`,
    design.dark ? 'site--dark' : '',
    mobile ? 'site--mobile' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const selectedItem = items.find((entry) => entry.id === selectedItemId) ?? items[0];

  const scrollToForm = () => {
    const node = formRef.current;
    if (!node) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    const first = node.querySelector<HTMLElement>('input, select, textarea');
    first?.focus({ preventScroll: true });
  };

  const selectItem = (entry: ItemSpec) => {
    setSelectedItemId(entry.id);
    if (itemField) {
      setValues((previous) => ({ ...previous, [itemField.id]: entry.title }));
      setErrors((previous) => {
        if (!previous[itemField.id]) return previous;
        const next = { ...previous };
        delete next[itemField.id];
        return next;
      });
    }
    setGeneralError(null);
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
      const match = items.find((entry) => entry.title === value);
      if (match) setSelectedItemId(match.id);
    }
    setGeneralError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const seed = Date.now();
    const response = processSubmission(spec, values, items, {
      seed,
      chosenItemId: selectedItemId,
      active: { processing: hasProcessing, storage: hasStorage, io: hasIo, ui: hasUi },
    });

    if (!response.ok) {
      setErrors(response.errors);
      setGeneralError(response.generalError ?? null);
      const fieldCount = Object.keys(response.errors).length;
      onEvent(
        'warn',
        response.generalError ?? `submit blocked · ${fieldCount} field${fieldCount === 1 ? '' : 's'} need attention`,
      );
      const firstInvalid = Object.keys(response.errors)[0];
      if (firstInvalid) {
        window.setTimeout(() => {
          document.getElementById(`preview-field-${firstInvalid}`)?.focus();
        }, 0);
      }
      return;
    }

    if (response.items) setItems(response.items);
    setResult(response);
    setErrors({});
    setGeneralError(null);

    const record = response.record;
    if (!record) return;
    onEvent('submit', `submit → ${record.reference} · ${record.itemTitle}`);

    if (response.stored) {
      setStoredCount((count) => count + 1);
      const remaining = response.items?.find((entry) => entry.id === record.itemId)?.capacity;
      onEvent(
        'store',
        `stored in ${spec.storage.collection}${remaining !== undefined ? ` · ${remaining} ${unitLabel(spec.storage.unit, remaining)} left` : ''}`,
      );
    } else {
      onEvent('warn', 'Storage block removed · nothing was saved');
    }

    if (response.outbound) {
      onEvent('io', `${spec.io.outbound} ${hasQueue ? 'queued' : 'sent'} → ${response.outbound.to}`);
    }
    if (!hasUi) onEvent('warn', 'UI block removed · result view skipped');
    if (!hasProcessing) onEvent('warn', 'Logic block removed · capacity and pricing skipped');
    if (hasTelemetry) onEvent('tune', `trace exported · p95 target ${sliders.speed >= 66 ? 'tight' : 'balanced'}`);
  };

  const startAnother = () => {
    const fresh = initialValues(spec);
    const field = primaryItemField(spec);
    const title = field ? fresh[field.id] : undefined;
    const firstId = items.find((entry) => entry.title === title)?.id ?? items[0]?.id ?? spec.items[0]?.id ?? '';
    setResult(null);
    setErrors({});
    setGeneralError(null);
    setValues(fresh);
    setSelectedItemId(firstId);
    setSearchQuery('');
  };

  /* ---------------- No interface block ---------------- */

  if (!present.has('ui')) {
    return (
      <div className={`${rootClass} site--paused`} style={style} data-testid="preview-app" data-design={design.id}>
        <div className="site-paused-card">
          <span className="site-paused-mark" aria-hidden="true">
            <Motif name={spec.motif} />
          </span>
          <span className="site-kicker">Preview paused</span>
          <h2>No UI interface in this program.</h2>
          <p>
            Drag <strong>UI</strong> from the Blocks shelf back onto the canvas.
          </p>
        </div>
      </div>
    );
  }

  /* ---------------- Auth gate ---------------- */

  if (hasAuth && !authPassed) {
    return (
      <div className={`${rootClass} site--gate`} style={style} data-testid="preview-app" data-design={design.id}>
        <div className="site-gate-card">
          <span className="site-gate-icon" aria-hidden="true">
            <Icon name="lock" size={20} />
          </span>
          <span className="site-kicker">auth.emailGate · 30-minute session</span>
          <h2>{spec.title}</h2>
          <p>This program is gated by the Auth block. Enter an email to open a 30-minute preview session.</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!authEmail.trim()) return;
              setAuthPassed(true);
              onEvent('auth', `session verified · 30m · ${authEmail.trim()}`);
            }}
          >
            <label htmlFor="preview-auth-email">Email</label>
            <input
              id="preview-auth-email"
              type="email"
              value={authEmail}
              onChange={(event) => setAuthEmail(event.target.value)}
              required
              autoComplete="email"
            />
            <button type="submit" className="site-btn site-btn--primary">
              Continue to preview
              <Icon name="arrow-right" size={15} />
            </button>
          </form>
          <span className="site-gate-foot">No email is sent — this is a scripted preview.</span>
        </div>
      </div>
    );
  }

  /* ---------------- Confirmation view ---------------- */

  if (result) {
    const record = result.record;
    const showTotal = hasProcessing && spec.processing.priceFromItem && record;
    const notes: string[] = [];
    if (hasIo) notes.push(hasQueue ? `${spec.io.outbound} queued with retries` : `Instant ${spec.io.outbound.toLowerCase()}`);
    if (hasRateLimit) notes.push(`rate limited · ${sliders.security >= 83 ? 6 : 10}/min`);
    if (hasAuth) notes.push('signed session · 30m');
    return (
      <div className={rootClass} style={style} data-testid="preview-app" data-design={design.id}>
        <header className="site-nav">
          <div className="site-brand">
            <span className="site-brand-mark" aria-hidden="true" />
            <span>{spec.title}</span>
          </div>
          <span className="site-nav-note">{spec.tags.slice(0, 2).join(' · ')}</span>
        </header>

        <div className="site-success">
          <div className="site-success-card">
            <span className="site-success-mark" aria-hidden="true">
              <Motif name={spec.motif} />
            </span>
            <span className="site-kicker">
              {result.record?.reference} · {spec.output.label}
            </span>
            {result.confirmation ? (
              <>
                <h2>{result.confirmation.title}</h2>
                <p className="site-success-body">{result.confirmation.body}</p>
              </>
            ) : (
              <>
                <h2>Response recorded.</h2>
                <p className="site-success-body">
                  The Response block is removed, so no confirmation card was generated. Add it back from the Blocks shelf to
                  bring this screen back.
                </p>
              </>
            )}

            <dl className="site-success-grid">
              <div>
                <dt>Option</dt>
                <dd>{record?.itemTitle}</dd>
              </div>
              {showTotal && (
                <div>
                  <dt>Total</dt>
                  <dd>{formatMoney(result.total ?? 0)}</dd>
                </div>
              )}
              <div>
                <dt>Reference</dt>
                <dd className="site-mono">{record?.reference}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{result.stored ? 'Saved' : 'Not saved'}</dd>
              </div>
            </dl>

            {!result.stored && (
              <p className="site-warning">
                <Icon name="warn" size={14} /> Storage is off, so this submission was not saved and capacity was not reduced.
              </p>
            )}
            {!hasProcessing && (
              <p className="site-warning">
                <Icon name="warn" size={14} /> Logic is off, so capacity checks and pricing were skipped.
              </p>
            )}

            {result.outbound && (
              <div className="site-email">
                <div className="site-email-head">
                  <span className="site-email-tag">Outbound preview</span>
                  <span>{spec.io.outbound}</span>
                </div>
                <div className="site-email-meta">
                  <span>To</span> {result.outbound.to}
                </div>
                <div className="site-email-meta">
                  <span>Subject</span> {result.outbound.subject}
                </div>
                <p className="site-email-body" title={result.outbound.body}>
                  {result.outbound.body}
                </p>
              </div>
            )}

            {notes.length > 0 && <p className="site-form-note">{notes.join(' · ')}</p>}

            <div className="site-success-actions">
              <button type="button" className="site-btn site-btn--primary" onClick={startAnother}>
                Start another
                <Icon name="arrow-right" size={15} />
              </button>
              <span className="site-success-foot">
                {storedCount} {spec.storage.label}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- Main app view ---------------- */

  const query = searchQuery.trim().toLowerCase();
  const visibleItems =
    hasSearch && query
      ? items.filter((entry) =>
          [entry.title, entry.subtitle, entry.meta, entry.detail ?? '', entry.badge ?? ''].join(' ').toLowerCase().includes(query),
        )
      : items;

  const formNotes: string[] = [];
  if (hasIo) formNotes.push(hasQueue ? `${spec.io.outbound} queued · retries on failure` : `Instant ${spec.io.outbound.toLowerCase()}`);
  if (hasRateLimit) formNotes.push(`rate limit ${sliders.security >= 83 ? 6 : 10}/min`);
  if (hasAuth) formNotes.push('signed session');
  if (hasTelemetry) formNotes.push('traced');

  return (
    <div className={rootClass} style={style} data-testid="preview-app" data-design={design.id}>
      <header className="site-nav">
        <div className="site-brand">
          <span className="site-brand-mark" aria-hidden="true" />
          <span>{spec.title}</span>
        </div>
        {hasRealtime ? (
          <span className="site-live">
            <span className="site-live-dot" aria-hidden="true" />
            {liveCount} here now
          </span>
        ) : (
          <span className="site-nav-note">{spec.tags.slice(0, 2).join(' · ')}</span>
        )}
      </header>

      <section className="site-hero">
        <div className="site-hero-copy">
          <span className="site-kicker">{spec.kicker}</span>
          <h1>{spec.headline}</h1>
          <p>{spec.description}</p>
          <button type="button" className="site-cta" onClick={scrollToForm}>
            {spec.ctaLabel}
            <Icon name="arrow-right" size={14} />
          </button>
        </div>
        <Motif name={spec.motif} className="site-hero-motif" />
      </section>

      <main className="site-body">
        <section className="site-catalog" aria-labelledby="site-catalog-title">
          <div className="site-catalog-head">
            <h2 id="site-catalog-title">{spec.itemsLabel}</h2>
            <div className="site-catalog-meta">
              {hasStorage && (
                <span className="site-count">
                  {storedCount} {spec.storage.label}
                </span>
              )}
              {hasCache && <span className="site-pill">edge cached</span>}
            </div>
          </div>

          {hasSearch && (
            <div className="site-search">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={`Search ${spec.itemsLabel.toLowerCase()}…`}
                aria-label={`Search ${spec.itemsLabel.toLowerCase()}`}
              />
              {searchQuery && (
                <button type="button" className="site-search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                  <Icon name="x" size={13} />
                </button>
              )}
            </div>
          )}

          <div className="site-items">
            {visibleItems.map((entry) => {
              const isSelected = selectedItem?.id === entry.id;
              const isFull = entry.capacity !== undefined && entry.capacity <= 0;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`site-item${isSelected ? ' is-selected' : ''}${isFull ? ' is-full' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => selectItem(entry)}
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
                      <span className={`site-item-cap${isFull ? ' is-out' : ''}`}>
                        {isFull ? 'Full' : `${entry.capacity} ${unitLabel(spec.storage.unit, entry.capacity)} left`}
                      </span>
                    )}
                    <span className="site-item-radio" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
            {visibleItems.length === 0 && (
              <div className="site-empty">
                <strong>Nothing matches “{searchQuery.trim()}”.</strong>
                <button type="button" className="site-link-btn" onClick={() => setSearchQuery('')}>
                  Clear search
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="site-form-card" ref={formRef} aria-labelledby="site-form-title">
          <h3 id="site-form-title">{spec.formTitle}</h3>
          <form onSubmit={handleSubmit} noValidate>
            {spec.fields.map((field) => {
              const id = `preview-field-${field.id}`;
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
                      aria-describedby={error ? `${id}-error` : undefined}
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
                      aria-describedby={error ? `${id}-error` : undefined}
                    />
                  ) : (
                    <input
                      id={id}
                      type={field.type === 'tel' ? 'tel' : field.type}
                      value={value}
                      placeholder={field.placeholder}
                      onChange={(event) => updateField(field, event.target.value)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                      autoComplete={field.type === 'email' ? 'email' : field.type === 'tel' ? 'tel' : 'off'}
                    />
                  )}
                  {error && (
                    <span className="site-error" id={`${id}-error`} role="alert">
                      {error}
                    </span>
                  )}
                </div>
              );
            })}

            {generalError && (
              <p className="site-form-error" role="alert">
                <Icon name="warn" size={14} /> {generalError}
              </p>
            )}

            <button type="submit" className="site-btn site-btn--primary site-submit">
              {spec.submitLabel}
              <Icon name="arrow-right" size={15} />
            </button>
            {formNotes.length > 0 && <p className="site-form-note">{formNotes.join(' · ')}</p>}
          </form>
        </aside>
      </main>
    </div>
  );
}
