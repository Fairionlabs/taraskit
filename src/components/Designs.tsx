import { useState, type CSSProperties, type FormEvent } from 'react';
import {
  getInspirationCue,
  hasAnyHints,
  parseInspiration,
  type DesignTheme,
  type InspirationCue,
} from '../lib/designs';
import type { AppSpec, DesignHints, DesignId } from '../types';
import { Icon, Motif } from './Icons';

type ColorHintKey = 'accent' | 'background' | 'text' | 'surface';

interface DesignsProps {
  spec: AppSpec;
  designs: DesignTheme[];
  designId: DesignId;
  hints: DesignHints;
  onSelectDesign: (id: DesignId) => void;
  onHintsChange: (hints: DesignHints) => void;
  onOpenFullPage: (id: DesignId, device: 'desktop' | 'mobile') => void;
}

const COLOR_FIELDS: { key: ColorHintKey; label: string }[] = [
  { key: 'accent', label: 'Accent' },
  { key: 'background', label: 'Background' },
  { key: 'text', label: 'Text' },
  { key: 'surface', label: 'Surface' },
];

const MAX_LINKS = 5;

function thumbStyle(design: DesignTheme): CSSProperties {
  return {
    '--dt-bg': design.bg,
    '--dt-card': design.card,
    '--dt-ink': design.ink,
    '--dt-accent': design.accent,
    '--dt-soft': design.soft,
    '--dt-muted': design.muted,
    '--dt-display':
      design.display === 'serif'
        ? "'Fraunces Variable', Georgia, serif"
        : "'Bricolage Grotesque Variable', 'DM Sans Variable', sans-serif",
  } as CSSProperties;
}

/** A tiny, static poster of the design — enough to recognise its essence at a glance. */
function DesignThumbnail({ spec, design }: { spec: AppSpec; design: DesignTheme }) {
  const items = spec.items.slice(0, 2);
  return (
    <span
      className={`design-thumb design-thumb--${design.layout} design-thumb--${design.radius}${design.dark ? ' is-dark' : ''}`}
      style={thumbStyle(design)}
      aria-hidden="true"
    >
      <span className="dt-nav">
        <span className="dt-brand">
          <span className="dt-mark" />
          {spec.title}
        </span>
        <span className="dt-nav-note">{spec.tags[0] ?? 'live'}</span>
      </span>
      <span className="dt-hero">
        <span className="dt-hero-copy">
          <span className="dt-kicker">{spec.kicker}</span>
          <span className="dt-headline">{spec.headline}</span>
        </span>
        <Motif name={spec.motif} className="dt-motif" />
      </span>
      <span className="dt-body">
        <span className="dt-catalog">
          <span className="dt-catalog-head">
            <span>{spec.itemsLabel}</span>
            <span>{spec.items.length}</span>
          </span>
          {items.map((item, index) => (
            <span className={`dt-item${index === 0 ? ' is-first' : ''}`} key={item.id}>
              <span className="dt-item-row">
                <span className="dt-item-title">{item.title}</span>
                {item.price !== undefined && <span className="dt-item-price">${item.price}</span>}
              </span>
              <span className="dt-item-sub">{item.subtitle}</span>
            </span>
          ))}
        </span>
        <span className="dt-form">
          <span className="dt-form-title">{spec.formTitle}</span>
          <span className="dt-line" />
          <span className="dt-line dt-line--short" />
          <span className="dt-btn">{spec.submitLabel}</span>
        </span>
      </span>
    </span>
  );
}

export function Designs({
  spec,
  designs,
  designId,
  hints,
  onSelectDesign,
  onHintsChange,
  onOpenFullPage,
}: DesignsProps) {
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const activeDesign = designs.find((design) => design.id === designId) ?? designs[0];
  const cue: InspirationCue | null = getInspirationCue(hints);
  const hintsActive = hasAnyHints(hints);

  const addLink = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLinkError(null);
    const parsed = parseInspiration(linkDraft);
    if (!parsed) {
      setLinkError('Enter a link like stripe.com or https://linear.app');
      return;
    }
    if (hints.inspiration.includes(parsed.url)) {
      setLinkError('That link is already in your hints.');
      return;
    }
    if (hints.inspiration.length >= MAX_LINKS) {
      setLinkError(`Up to ${MAX_LINKS} inspiration links for now.`);
      return;
    }
    onHintsChange({ ...hints, inspiration: [...hints.inspiration, parsed.url] });
    setLinkDraft('');
  };

  return (
    <div className="designs-tab" data-testid="designs">
      <section className="design-hints" aria-labelledby="design-hints-title">
        <div className="hints-head">
          <div className="hints-heading">
            <h3 id="design-hints-title">Design hints</h3>
          </div>
          {hintsActive && (
            <button
              type="button"
              className="hints-clear"
              onClick={() => {
                onHintsChange({ accent: null, background: null, text: null, surface: null, inspiration: [] });
                setLinkDraft('');
                setLinkError(null);
              }}
            >
              Clear hints
            </button>
          )}
        </div>

        <div className="hints-grid">
          <div className="hint-colors" role="group" aria-label="Colour hints">
            {COLOR_FIELDS.map(({ key, label }) => {
              const custom = hints[key];
              const fallback =
                key === 'text'
                  ? activeDesign.ink
                  : key === 'surface'
                    ? activeDesign.card
                    : key === 'background'
                      ? activeDesign.bg
                      : activeDesign.accent;
              const shown = custom ?? fallback;
              return (
                <div className={`hint-color${custom ? ' is-custom' : ''}`} key={key}>
                  <span className="hint-color-label">{label}</span>
                  <label className="hint-color-picker" title={`Pick a ${label.toLowerCase()} colour hint`}>
                    <input
                      type="color"
                      value={shown}
                      onChange={(event) => onHintsChange({ ...hints, [key]: event.target.value })}
                      aria-label={`${label} colour hint`}
                      data-hint-color={key}
                    />
                    <code>{custom ?? 'auto'}</code>
                  </label>
                  {custom && (
                    <button
                      type="button"
                      className="hint-reset"
                      onClick={() => onHintsChange({ ...hints, [key]: null })}
                      aria-label={`Reset ${label.toLowerCase()} colour hint`}
                    >
                      <Icon name="x" size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hint-inspiration">
            <span className="hint-sub">Inspiration links</span>
            <form className="hint-link-form" onSubmit={addLink}>
              <Icon name="link" size={14} />
              <input
                type="text"
                value={linkDraft}
                onChange={(event) => {
                  setLinkDraft(event.target.value);
                  if (linkError) setLinkError(null);
                }}
                placeholder="Paste a link — e.g. stripe.com"
                aria-label="Inspiration link"
                spellCheck={false}
              />
              <button type="submit" disabled={!linkDraft.trim()}>
                Add
              </button>
            </form>

            {hints.inspiration.length > 0 ? (
              <div className="hint-links" aria-label="Inspiration links added">
                {hints.inspiration.map((link) => {
                  const parsed = parseInspiration(link);
                  const host = parsed?.host ?? link;
                  return (
                    <span className="hint-link-chip" key={link}>
                      <span>{host}</span>
                      <button
                        type="button"
                        onClick={() => onHintsChange({ ...hints, inspiration: hints.inspiration.filter((entry) => entry !== link) })}
                        aria-label={`Remove ${host} inspiration link`}
                      >
                        <Icon name="x" size={11} />
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="hint-note">Known sites supply a palette cue; any link is noted and nudges the accent.</p>
            )}

            {cue && (
              <p className="hint-cue">
                <Icon name="sparkles" size={12} />
                <span>
                  Cue from <strong>{cue.label}</strong>
                  {cue.accent ? (
                    <>
                      {' '}
                      · accent <code>{cue.accent}</code>
                    </>
                  ) : null}
                  {cue.background ? (
                    <>
                      {' '}
                      · background <code>{cue.background}</code>
                    </>
                  ) : null}
                </span>
              </p>
            )}
            {linkError && (
              <p className="hint-error" role="alert">
                {linkError}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="design-grid">
        {designs.map((design, index) => {
          const selected = design.id === designId;
          return (
            <article className={`design-card${selected ? ' is-selected' : ''}`} key={design.id} data-design-card={design.id}>
              <button
                type="button"
                className="design-select"
                onClick={() => onSelectDesign(design.id)}
                aria-pressed={selected}
                aria-label={`Select ${design.name} design: ${design.essence}`}
              >
                <span className="design-thumb-wrap">
                  <DesignThumbnail spec={spec} design={design} />
                </span>
                <span className="design-meta">
                  <span className="design-top">
                    <span className="design-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="design-name">{design.name}</span>
                    {selected && (
                      <span className="design-selected">
                        <span className="status-dot" aria-hidden="true" />
                        Selected
                      </span>
                    )}
                  </span>
                  <span className="design-essence">{design.essence}</span>
                  <span className="design-tags">
                    {design.tags.slice(0, 3).map((tag) => (
                      <span className="design-tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                    {design.customized && <span className="design-tag design-tag--hint">Hints applied</span>}
                  </span>
                  <span className="design-swatches" aria-hidden="true">
                    <span style={{ background: design.bg }} />
                    <span style={{ background: design.card }} />
                    <span style={{ background: design.accent }} />
                    <span style={{ background: design.ink }} />
                    <code>{design.accent}</code>
                  </span>
                </span>
              </button>

              <div className="design-actions">
                <button
                  type="button"
                  className="design-view-btn"
                  onClick={() => onOpenFullPage(design.id, 'desktop')}
                  aria-label={`Open ${design.name} full page on desktop`}
                >
                  <Icon name="desktop" size={13} />
                  Full page · Desktop
                </button>
                <button
                  type="button"
                  className="design-view-btn"
                  onClick={() => onOpenFullPage(design.id, 'mobile')}
                  aria-label={`Open ${design.name} full page on mobile`}
                >
                  <Icon name="phone" size={13} />
                  Mobile
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <p className="designs-foot">
        <Icon name="info" size={14} />
        Designs are presentation only — your blocks, generated code, tests and runbook stay exactly the same.
      </p>
    </div>
  );
}
