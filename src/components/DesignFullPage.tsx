import { useEffect, useRef } from 'react';
import type { DesignTheme } from '../lib/designs';
import type { AppModel, AppSpec, BlockKey, DesignId, Sliders } from '../types';
import { Icon } from './Icons';
import { PreviewApp } from './PreviewApp';

interface DesignFullPageProps {
  spec: AppSpec;
  design: DesignTheme;
  designs: DesignTheme[];
  sliders: Sliders;
  present: Set<BlockKey>;
  model?: AppModel;
  device: 'desktop' | 'mobile';
  /** The design currently selected for the project (viewing another one does not change this). */
  selectedDesignId?: DesignId;
  onDeviceChange: (device: 'desktop' | 'mobile') => void;
  /** Switch which design is being viewed without selecting it. */
  onViewDesign: (id: DesignId) => void;
  /** Explicitly select a design for the project. */
  onSelectDesign: (id: DesignId) => void;
  onClose: () => void;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'preview'
  );
}

export function DesignFullPage({
  spec,
  design,
  designs,
  sliders,
  present,
  model,
  device,
  selectedDesignId,
  onDeviceChange,
  onViewDesign,
  onSelectDesign,
  onClose,
}: DesignFullPageProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    document.body.classList.add('has-overlay');
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('has-overlay');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const slug = slugify(spec.title);

  return (
    <div className="design-fullpage" role="dialog" aria-modal="true" aria-label={`${design.name} full-page preview`}>
      <header className="dfp-bar">
        <div className="dfp-title">
          <div className="dfp-title-row">
            <h2>{design.name}</h2>
            <span className={`dfp-status${design.id === selectedDesignId ? ' is-selected' : ''}`} data-testid="dfp-status">
              {design.id === selectedDesignId ? 'Selected design' : 'Preview only — not selected'}
            </span>
          </div>
          <p>{design.essence}</p>
        </div>

        <div className="dfp-controls">
          <div className="dfp-switcher" role="group" aria-label="Design">
            {designs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`${entry.id === design.id ? 'is-active' : ''}${entry.id === selectedDesignId ? ' is-selected-design' : ''}`}
                aria-pressed={entry.id === design.id}
                title={entry.id === selectedDesignId ? 'Selected design' : 'View this design without selecting it'}
                onClick={() => onViewDesign(entry.id)}
              >
                {entry.name}
                {entry.id === selectedDesignId ? ' · selected' : ''}
              </button>
            ))}
          </div>

          {design.id !== selectedDesignId && (
            <button
              type="button"
              className="dfp-use-design"
              onClick={() => onSelectDesign(design.id)}
              data-testid="use-this-design"
            >
              Use this design
            </button>
          )}

          <div className="dfp-device" role="group" aria-label="Preview device">
            <button
              type="button"
              className={device === 'desktop' ? 'is-active' : ''}
              aria-pressed={device === 'desktop'}
              onClick={() => onDeviceChange('desktop')}
            >
              <Icon name="desktop" size={14} />
              Desktop
            </button>
            <button
              type="button"
              className={device === 'mobile' ? 'is-active' : ''}
              aria-pressed={device === 'mobile'}
              onClick={() => onDeviceChange('mobile')}
            >
              <Icon name="phone" size={14} />
              Mobile
            </button>
          </div>

          <button ref={closeRef} type="button" className="dfp-close" onClick={onClose}>
            <Icon name="x" size={15} />
            Back to studio
            <kbd>Esc</kbd>
          </button>
        </div>
      </header>

      <div className={`dfp-stage dfp-stage--${device}`}>
        <div className={`dfp-frame dfp-frame--${device}`}>
          <div className="dfp-frame-bar">
            <span className="dfp-frame-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="dfp-frame-url">
              <Icon name="lock" size={10} />
              {slug}.taraskit.app
            </span>
            <span className="dfp-frame-tag">{device === 'desktop' ? 'Desktop' : 'Mobile · 390'}</span>
          </div>
          <div className="dfp-frame-body">
            <PreviewApp
              key={`${design.id}-${device}`}
              spec={spec}
              design={design}
              sliders={sliders}
              present={present}
              onEvent={() => undefined}
              mobile={device === 'mobile'}
              model={model}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
