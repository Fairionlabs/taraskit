import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  getInspirationCue,
  hasAnyHints,
  parseInspiration,
  type DesignTheme,
  type ImageCue,
  type InspirationCue,
} from '../lib/designs';
import type { AppSpec, BlockKey, DesignHints, DesignId, SiteReference, Sliders } from '../types';
import { Icon } from './Icons';
import { PreviewApp } from './PreviewApp';

type ColorHintKey = 'accent' | 'background' | 'text' | 'surface';

interface DesignsProps {
  spec: AppSpec;
  designs: DesignTheme[];
  designId: DesignId;
  hints: DesignHints;
  sliders: Sliders;
  present: Set<BlockKey>;
  imageCues?: ImageCue[];
  siteReferences?: SiteReference[];
  onSelectDesign: (id: DesignId) => void;
  onHintsChange: (hints: DesignHints) => void;
  onRegenerateDesigns?: () => void;
  onOpenFullPage: (id: DesignId, device: 'desktop' | 'mobile') => void;
  /** When the generated app is aligned and the live runner is running, the selected design previews the real app. */
  liveAppUrl?: string | null;
  liveAppKey?: number;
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

const PROTOTYPE_WIDTH = 1040;

/** A scaled, live prototype of the direction — same runtime as the full preview. */
function ScaledPrototype({
  spec,
  design,
  sliders,
  present,
  liveAppUrl,
  liveAppKey,
}: {
  spec: AppSpec;
  design: DesignTheme;
  sliders: Sliders;
  present: Set<BlockKey>;
  liveAppUrl?: string | null;
  liveAppKey?: number;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.34);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    viewport.inert = true;
    const update = () => {
      const width = viewport.clientWidth;
      if (width > 0) setScale(width / PROTOTYPE_WIDTH);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="design-prototype-viewport" ref={viewportRef} aria-hidden="true">
      <div className="design-prototype-canvas" style={{ width: PROTOTYPE_WIDTH, transform: `scale(${scale})` }}>
        {liveAppUrl ? (
          <iframe
            key={`${liveAppUrl}-${liveAppKey ?? 0}`}
            className="design-live-frame"
            src={liveAppUrl}
            title={`${design.name} live app`}
            data-testid="design-live-frame"
            tabIndex={-1}
          />
        ) : (
          <PreviewApp
            spec={spec}
            design={design}
            sliders={sliders}
            present={present}
            onEvent={() => undefined}
            mobile={false}
          />
        )}
      </div>
    </div>
  );
}

function DesignThumbnail({
  spec,
  design,
  sliders,
  present,
  liveAppUrl,
  liveAppKey,
}: {
  spec: AppSpec;
  design: DesignTheme;
  sliders: Sliders;
  present: Set<BlockKey>;
  liveAppUrl?: string | null;
  liveAppKey?: number;
}) {
  return (
    <div
      className={`design-thumb design-thumb--${design.layout} design-thumb--${design.radius}${design.dark ? ' is-dark' : ''}`}
      style={thumbStyle(design)}
    >
      <ScaledPrototype spec={spec} design={design} sliders={sliders} present={present} liveAppUrl={liveAppUrl} liveAppKey={liveAppKey} />
    </div>
  );
}

export function Designs({
  spec,
  designs,
  designId,
  hints,
  sliders,
  present,
  imageCues = [],
  siteReferences = [],
  onSelectDesign,
  onHintsChange,
  onRegenerateDesigns,
  onOpenFullPage,
  liveAppUrl = null,
  liveAppKey,
}: DesignsProps) {
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const activeDesign = designs.find((design) => design.id === designId) ?? designs[0];
  const cue: InspirationCue | null = getInspirationCue(hints, siteReferences);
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
          <div className="hints-head-actions">
            {onRegenerateDesigns && (
              <button type="button" className="hints-regenerate" onClick={onRegenerateDesigns}>
                <Icon name="sparkles" size={12} />
                Regenerate directions
              </button>
            )}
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
              <p className="hint-note">
                Known sites, fetched pages and reference images supply palette cues; each direction interprets them
                differently.
              </p>
            )}

            {(cue || imageCues.length > 0) && (
              <p className="hint-cue">
                <Icon name="sparkles" size={12} />
                <span>
                  {cue ? (
                    <>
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
                    </>
                  ) : null}
                  {cue && imageCues.length > 0 ? ' · ' : null}
                  {imageCues.length > 0 ? (
                    <>
                      palette from <strong>{imageCues.length}</strong> reference image{imageCues.length === 1 ? '' : 's'}
                      {imageCues[0]?.accent ? (
                        <>
                          {' '}
                          · accent <code>{imageCues[0].accent}</code>
                        </>
                      ) : null}
                    </>
                  ) : null}
                  {cue && (cue.feel || cue.typography || cue.layout) ? (
                    <span className="hint-cue-profile">
                      Read as: {[cue.feel, cue.typography, cue.layout].filter(Boolean).join(' · ')}
                      {cue.density ? ` · ${cue.density} density` : ''}
                      {cue.radius ? ` · ${cue.radius} shapes` : ''}
                    </span>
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

      <div className="designs-current" data-testid="designs-current">
        <span className="status-dot" aria-hidden="true" />
        Selected design: <strong>{activeDesign.name}</strong>
        <span className="designs-current-note">live in Preview · use View buttons to preview another without selecting it</span>
      </div>

      <div className="design-grid">
        {designs.map((design, index) => {
          const selected = design.id === designId;
          return (
            <article
              className={`design-card${selected ? ' is-selected' : ''}`}
              key={design.id}
              data-design-card={design.id}
              data-selected={selected ? 'true' : 'false'}
              aria-current={selected ? 'true' : undefined}
            >
              {selected && <span className="design-selected-ribbon">Selected · implemented in Preview</span>}
              <div className="design-thumb-wrap">
                <DesignThumbnail
                  spec={spec}
                  design={design}
                  sliders={sliders}
                  present={present}
                  liveAppUrl={selected ? liveAppUrl : null}
                  liveAppKey={liveAppKey}
                />
                <button
                  type="button"
                  className="design-prototype-open"
                  onClick={() => onOpenFullPage(design.id, 'desktop')}
                  aria-label={`View ${design.name} prototype without selecting it`}
                  title="View without selecting"
                >
                  <Icon name="desktop" size={13} />
                  View prototype
                </button>
              </div>
              <button
                type="button"
                className="design-select"
                onClick={() => onSelectDesign(design.id)}
                aria-pressed={selected}
                aria-label={`Use ${design.name} design: ${design.essence}`}
              >
                <span className="design-meta">
                  <span className="design-top">
                    <span className="design-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="design-name">{design.name}</span>
                    {selected && (
                      <span className="design-selected">
                        <span className="status-dot" aria-hidden="true" />
                        Selected · in Preview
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
                    {design.source === 'agent' && <span className="design-tag design-tag--ai">AI direction</span>}
                    {design.cueFrom && <span className="design-tag design-tag--hint">From {design.cueFrom}</span>}
                    {design.customized && !design.cueFrom && <span className="design-tag design-tag--hint">Hints applied</span>}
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
                  aria-label={`View ${design.name} prototype on desktop without selecting it`}
                  title="View without selecting"
                >
                  <Icon name="desktop" size={13} />
                  View · Desktop
                </button>
                <button
                  type="button"
                  className="design-view-btn"
                  onClick={() => onOpenFullPage(design.id, 'mobile')}
                  aria-label={`View ${design.name} prototype on mobile without selecting it`}
                  title="View without selecting"
                >
                  <Icon name="phone" size={13} />
                  View · Mobile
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
