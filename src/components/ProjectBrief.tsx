import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { DIRECTION_MAX, DIRECTION_MIN } from '../data/config';
import { IDEA_PRESETS } from '../data/templates';
import { formatBytes } from '../lib/attachments';
import { parseInspiration } from '../lib/designs';
import type { Attachment, DesignHints } from '../types';
import { Icon } from './Icons';

const MAX_LINKS = 5;

export interface ProjectBriefProps {
  name: string;
  idea: string;
  problem: string;
  audience: string;
  optionCount: number;
  isGenerating: boolean;
  locked: boolean;
  attachments: Attachment[];
  hints: DesignHints;
  onAddAttachments: (files: FileList) => void;
  onAddDesignImages: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onNameChange: (value: string) => void;
  onIdeaChange: (value: string) => void;
  onProblemChange: (value: string) => void;
  onAudienceChange: (value: string) => void;
  onCountChange: (value: number) => void;
  onApplyPreset: (preset: (typeof IDEA_PRESETS)[number]) => void;
  onCommit: () => void;
  onHintsChange: (hints: DesignHints) => void;
}

export function ProjectBrief({
  name,
  idea,
  problem,
  audience,
  optionCount,
  isGenerating,
  locked,
  attachments,
  hints,
  onAddAttachments,
  onAddDesignImages,
  onRemoveAttachment,
  onNameChange,
  onIdeaChange,
  onProblemChange,
  onAudienceChange,
  onCountChange,
  onApplyPreset,
  onCommit,
  onHintsChange,
}: ProjectBriefProps) {
  const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl↵';
  const contextRef = useRef<HTMLInputElement>(null);
  const designRef = useRef<HTMLInputElement>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const contextFiles = attachments.filter((entry) => entry.role !== 'design');
  const designImages = attachments.filter((entry) => entry.role === 'design');

  const handleContextFiles = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) onAddAttachments(event.target.files);
    event.target.value = '';
  };

  const handleDesignFiles = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) onAddDesignImages(event.target.files);
    event.target.value = '';
  };

  const addLink = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLinkError(null);
    const parsed = parseInspiration(linkDraft);
    if (!parsed) {
      setLinkError('Enter a link like stripe.com or https://linear.app');
      return;
    }
    if (hints.inspiration.includes(parsed.url)) {
      setLinkError('That link is already in your references.');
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
    <div className={`brief-page${locked ? ' is-locked' : ''}`} data-testid="project-brief">
      <section className="brief-page-section" aria-label="Brief">
        <label className="brief-name-field">
          <span className="field-caption">App name · optional</span>
          <input
            type="text"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            readOnly={locked}
            maxLength={60}
            placeholder="Name this app — leave blank to use the project ID"
            spellCheck={false}
            data-testid="brief-app-name"
          />
        </label>
        <div className="brief-grid">
          <label className="brief-field brief-field--idea">
            <span className="field-caption">What should it do?</span>
            <textarea
              value={idea}
              onChange={(event) => onIdeaChange(event.target.value)}
              onKeyDown={(event) => {
                if (locked) return;
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  onCommit();
                }
              }}
              readOnly={locked}
              rows={3}
              maxLength={280}
              placeholder="A booking page for a neighborhood pottery studio…"
              spellCheck={false}
            />
          </label>

          <label className="brief-field">
            <span className="field-caption">What problem does it solve?</span>
            <textarea
              value={problem}
              onChange={(event) => onProblemChange(event.target.value)}
              readOnly={locked}
              rows={3}
              maxLength={260}
              placeholder="People want to try a class without committing to a course…"
              spellCheck={false}
            />
          </label>

          <label className="brief-field">
            <span className="field-caption">Who is it for?</span>
            <textarea
              value={audience}
              onChange={(event) => onAudienceChange(event.target.value)}
              readOnly={locked}
              rows={3}
              maxLength={140}
              placeholder="e.g. first-time visitors, local parents…"
              spellCheck={false}
            />
          </label>
        </div>

        <div className="brief-controls">
          <div className="preset-row" role="group" aria-label="Example briefs">
            <span className="preset-label">Try</span>
            {IDEA_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`preset-chip${idea.trim() === preset.idea ? ' is-active' : ''}`}
                onClick={() => onApplyPreset(preset)}
                disabled={locked}
                title={preset.audience}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="brief-actions">
            <div className="brief-action-group">
              <label
                className="count-control count-control--range"
                title="Number of directions — 0 compiles straight from the brief"
              >
                <span className="count-label">Directions</span>
                <input
                  type="range"
                  min={DIRECTION_MIN}
                  max={DIRECTION_MAX}
                  step={1}
                  value={optionCount}
                  onChange={(event) => onCountChange(Number(event.target.value))}
                  disabled={locked}
                  aria-label="Number of directions"
                  aria-valuetext={`${optionCount} directions`}
                  data-direction-count
                />
                <span className="count-value">{optionCount}</span>
              </label>
              {optionCount === 0 && !locked && (
                <span className="brief-count-note">Compiles straight from the brief</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="brief-page-section" aria-label="Context">
        <div className="brief-page-section-head">
          <h3>Context</h3>
          <span>optional · images and documents that inform the AI</span>
        </div>
        <div className="brief-attachments">
          <button
            type="button"
            className="attach-btn"
            onClick={() => contextRef.current?.click()}
            aria-label="Add images or documents as AI context"
            title="Add images or documents as AI context"
          >
            <Icon name="plus" size={13} />
            Add context
          </button>
          <input
            ref={contextRef}
            type="file"
            multiple
            accept="image/*,.pdf,.md,.txt,.csv,.json,.yaml,.yml,.toml,.html,.ts,.tsx,.js,.jsx,.py,.rb,.go,.rs,.java,.css,.scss"
            onChange={handleContextFiles}
            aria-label="Upload images or documents"
            hidden
          />
          {contextFiles.map((entry) => (
            <span className="attach-chip" key={entry.id} title={`${entry.name} · ${formatBytes(entry.size)}`}>
              {entry.dataUrl ? (
                <img src={entry.dataUrl} alt="" className="attach-thumb" />
              ) : (
                <span className="attach-icon" aria-hidden="true">
                  <Icon name="book" size={11} />
                </span>
              )}
              <span className="attach-name">{entry.name}</span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(entry.id)}
                aria-label={`Remove ${entry.name}`}
                title={`Remove ${entry.name}`}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
        </div>
      </section>

      <section className="brief-page-section brief-design-section" aria-label="UI design">
        <div className="brief-page-section-head">
          <h3>UI design</h3>
          <span>optional · references and images — you can always define this later in the Designs tab</span>
        </div>

        <div className="brief-design-grid">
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
                aria-label="Design inspiration link"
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
              <p className="hint-note">Optional — paste sites whose look you like. You can add more in Designs later.</p>
            )}
            {linkError && (
              <p className="hint-error" role="alert">
                {linkError}
              </p>
            )}
          </div>

          <div className="brief-design-refs">
            <span className="hint-sub">Reference images</span>
            <div className="brief-attachments">
              <button
                type="button"
                className="attach-btn"
                onClick={() => designRef.current?.click()}
                aria-label="Add reference images for the UI design"
                title="Add reference images for the UI design"
              >
                <Icon name="plus" size={13} />
                Add reference images
              </button>
              <input
                ref={designRef}
                type="file"
                multiple
                accept="image/*"
                onChange={handleDesignFiles}
                aria-label="Upload design reference images"
                hidden
              />
              {designImages.map((entry) => (
                <span className="attach-chip attach-chip--design" key={entry.id} title={`${entry.name} · ${formatBytes(entry.size)}`}>
                  {entry.dataUrl ? (
                    <img src={entry.dataUrl} alt="" className="attach-thumb" />
                  ) : (
                    <span className="attach-icon" aria-hidden="true">
                      <Icon name="palette" size={11} />
                    </span>
                  )}
                  <span className="attach-name">{entry.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(entry.id)}
                    aria-label={`Remove ${entry.name}`}
                    title={`Remove ${entry.name}`}
                  >
                    <Icon name="x" size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="brief-footer">
        {locked ? (
          <span className="brief-locked-note">
            <Icon name="lock" size={12} />
            Brief locked after commit — ask the AI to change it, or add context above.
          </span>
        ) : (
          <button
            type="button"
            className="generate-btn brief-commit-btn"
            onClick={onCommit}
            disabled={isGenerating || idea.trim().length === 0}
          >
            {isGenerating ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Committing…
              </>
            ) : (
              <>
                <Icon name="check" size={16} />
                Commit brief
                <kbd>{shortcut}</kbd>
              </>
            )}
          </button>
        )}
      </footer>
    </div>
  );
}
