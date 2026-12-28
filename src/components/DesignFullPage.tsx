import { useEffect, useRef } from 'react';
import type { DesignTheme } from '../lib/designs';
import type { AppSpec, BlockKey, DesignId, Sliders } from '../types';
import { Icon } from './Icons';
import { PreviewApp } from './PreviewApp';

interface DesignFullPageProps {
  spec: AppSpec;
  design: DesignTheme;
  designs: DesignTheme[];
  sliders: Sliders;
  present: Set<BlockKey>;
  device: 'desktop' | 'mobile';
  onDeviceChange: (device: 'desktop' | 'mobile') => void;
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
  device,
  onDeviceChange,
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
          <h2>{design.name}</h2>
          <p>{design.essence}</p>
        </div>

        <div className="dfp-controls">
          <div className="dfp-switcher" role="group" aria-label="Design">
            {designs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={entry.id === design.id ? 'is-active' : ''}
                aria-pressed={entry.id === design.id}
                onClick={() => onSelectDesign(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>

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
              {slug}.tessera.app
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
            />
          </div>
        </div>
      </div>
    </div>
  );
}
