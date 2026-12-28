import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

interface ResizeHandleProps {
  /** vertical = a vertical bar that resizes columns; horizontal = a bar that resizes rows. */
  orientation: 'vertical' | 'horizontal';
  label: string;
  className?: string;
  onStart?: () => void;
  /** Delta in pixels from where the drag started (+x right, +y down). */
  onMove: (delta: number) => void;
  onEnd?: () => void;
  onReset: () => void;
  /** direction: -1 = left/up, +1 = right/down; coarse = Shift held. */
  onKey: (direction: -1 | 1, coarse: boolean) => void;
  valueNow?: number;
  valueMin?: number;
  valueMax?: number;
}

export function ResizeHandle({
  orientation,
  label,
  className,
  onStart,
  onMove,
  onEnd,
  onReset,
  onKey,
  valueNow,
  valueMin,
  valueMax,
}: ResizeHandleProps) {
  const dragging = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const bodyClasses = ['is-resizing', orientation === 'vertical' ? 'is-resizing-col' : 'is-resizing-row'];

  const stop = () => {
    if (!dragging.current) return;
    dragging.current = false;
    document.body.classList.remove(...bodyClasses);
    onEnd?.();
  };

  useEffect(
    () => () => {
      document.body.classList.remove(...bodyClasses);
    },
    // bodyClasses is derived from orientation, which never changes for a mounted handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    start.current = { x: event.clientX, y: event.clientY };
    document.body.classList.add(...bodyClasses);
    onStart?.();
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    onMove(orientation === 'vertical' ? dx : dy);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const negative = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const positive = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === negative) {
      event.preventDefault();
      onKey(-1, event.shiftKey);
    } else if (event.key === positive) {
      event.preventDefault();
      onKey(1, event.shiftKey);
    } else if (event.key === 'Home') {
      event.preventDefault();
      onReset();
    }
  };

  return (
    <div
      className={`resize-handle resize-handle--${orientation}${className ? ` ${className}` : ''}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={valueNow !== undefined ? Math.round(valueNow) : undefined}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={handleKeyDown}
      onDoubleClick={(event) => {
        event.preventDefault();
        onReset();
      }}
    >
      <span className="resize-grip" aria-hidden="true" />
    </div>
  );
}
