import type { DragEvent } from 'react';
import { BLOCKS, type BlockGroup, type BlockMeta } from '../data/blocks';
import type { BlockKey } from '../types';
import { BlockIcon, Icon } from './Icons';

interface PaletteProps {
  present: Set<BlockKey>;
  collapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  onAdd: (key: BlockKey) => void;
  pinned?: boolean;
  onTogglePin?: () => void;
}

const GROUPS: { id: BlockGroup; title: string; note: string }[] = [
  { id: 'interface', title: 'Interfaces', note: 'who the app talks to' },
  { id: 'loop', title: 'Core loop', note: 'minimum to run' },
  { id: 'modifier', title: 'Modifiers', note: 'auto from bars' },
];

export function Palette({ present, collapsed, onToggleCollapse, onAdd, pinned = false, onTogglePin }: PaletteProps) {
  const startDrag = (event: DragEvent<HTMLButtonElement>, key: BlockKey) => {
    event.dataTransfer.setData('application/x-taraskit-block', key);
    event.dataTransfer.setData('text/plain', key);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const renderItem = (item: BlockMeta) => {
    const inProgram = present.has(item.key);
    const ports = item.ports.map((port) => `${port.direction === 'in' ? 'in' : 'out'} ${port.name}`).join(' · ');
    return (
      <button
        key={item.key}
        type="button"
        className={`palette-item${inProgram ? ' is-present' : ''}`}
        draggable
        onDragStart={(event) => startDrag(event, item.key)}
        onClick={() => onAdd(item.key)}
        title={
          inProgram
            ? `${item.label} is in the program — click to inspect it`
            : `${item.hint} — ports: ${ports}`
        }
        aria-label={inProgram ? `${item.label}: in program, open inspector` : `Generate and add ${item.label} block`}
      >
        <span className={`palette-icon cat-${item.key}`}>
          <BlockIcon blockKey={item.key} size={15} />
        </span>
        <span className="palette-label">{item.label}</span>
        {item.audience && !collapsed && <span className="palette-aud">{item.audience}</span>}
        <span className="palette-state" aria-hidden="true">
          {inProgram ? <Icon name="check" size={13} /> : <Icon name="plus" size={13} />}
        </span>
      </button>
    );
  };

  return (
    <aside className={`palette${collapsed ? ' is-collapsed' : ''}`} aria-label="Block palette">
      <div
        className="palette-head"
        onDoubleClick={() => onToggleCollapse(!collapsed)}
        title={collapsed ? 'Double-click to expand the block palette' : 'Double-click to collapse the block palette to icons'}
      >
        <h2>Blocks</h2>
        {onTogglePin && (
          <button
            type="button"
            className={`palette-pin-btn${pinned ? ' is-pinned' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              onTogglePin();
            }}
            onDoubleClick={(event) => event.stopPropagation()}
            title={pinned ? 'Unpin blocks menu (overlay)' : 'Pin blocks menu to the left side'}
            aria-label={pinned ? 'Unpin blocks menu' : 'Pin blocks menu'}
            aria-pressed={pinned}
          >
            <Icon name="pin" size={13} />
          </button>
        )}
      </div>

      {GROUPS.map((group) => {
        const items = BLOCKS.filter((block) => block.group === group.id);
        if (!items.length) return null;
        return (
          <div className="palette-group" key={group.id} data-palette-group={group.id}>
            {collapsed ? null : (
              <div className="palette-group-title">
                <span>{group.title}</span>
                <span className="palette-group-rule" aria-hidden="true" />
                <span className="palette-group-note">{group.note}</span>
              </div>
            )}
            {items.map(renderItem)}
          </div>
        );
      })}
    </aside>
  );
}
