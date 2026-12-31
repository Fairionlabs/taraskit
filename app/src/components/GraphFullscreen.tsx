import { useEffect, useRef } from 'react';
import { Icon } from './Icons';
import { Palette } from './Palette';
import { ProgramCanvas, type ProgramCanvasProps } from './ProgramCanvas';

interface GraphFullscreenProps {
  /** Same props the inline canvas uses — one source of truth for both views. */
  canvas: ProgramCanvasProps;
  onClose: () => void;
}

export function GraphFullscreen({ canvas, onClose }: GraphFullscreenProps) {
  const exitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    exitRef.current?.focus();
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

  return (
    <div className="graph-fullscreen" role="dialog" aria-modal="true" aria-label="Program graph in full screen">
      <header className="graph-fs-top">
        <div className="graph-fs-title">
          <span className="graph-fs-project">{canvas.spec.title}</span>
          <span className="graph-fs-sub">
            {canvas.program.blocks.length} block{canvas.program.blocks.length === 1 ? '' : 's'} · {canvas.program.target}
          </span>
        </div>
        <button ref={exitRef} type="button" className="graph-fs-exit" onClick={onClose}>
          <Icon name="collapse" size={15} />
          Exit full screen
          <kbd>Esc</kbd>
        </button>
      </header>

      <div className="graph-fs-body">
        <Palette
          present={canvas.present}
          collapsed={false}
          onToggleCollapse={() => undefined}
          onAdd={canvas.onAdd}
        />
        <ProgramCanvas {...canvas} isFullscreen />
      </div>
    </div>
  );
}
