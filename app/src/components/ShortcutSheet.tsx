import { Icon } from './Icons';

interface ShortcutSheetProps {
  open: boolean;
  onClose: () => void;
}

const ROWS: [string, string][] = [
  ['⌘K / Ctrl K', 'Command palette'],
  ['?', 'Keyboard shortcuts'],
  ['G', 'Studio guide'],
  ['P', 'Preview'],
  ['D', 'Designs'],
  ['T', 'Tests'],
  ['C', 'Code'],
  ['H', 'History'],
  ['B', 'Project Brief'],
  ['A', 'Blocks flyout'],
  ['Esc', 'Dismiss the top layer'],
];

export function ShortcutSheet({ open, onClose }: ShortcutSheetProps) {
  if (!open) return null;
  return (
    <div
      className="overlay overlay--center"
      data-testid="shortcut-sheet"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="sheet-head">
          <h3>Keyboard shortcuts</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close shortcuts">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="sheet-body">
          {ROWS.map(([keys, label]) => (
            <div className="sheet-row" key={keys}>
              <span className="keys">
                {keys.split(' ').map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </span>
              <span>{label}</span>
            </div>
          ))}
          <div className="sheet-note">Single keys are ignored while typing in an input, textarea or the Co-op bar.</div>
        </div>
      </div>
    </div>
  );
}
