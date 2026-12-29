import { useEffect, useMemo, useRef, useState } from 'react';
import type { BlockKey } from '../types';
import type { IconName } from './Icons';
import { Icon } from './Icons';

export interface PaletteTool {
  id: string;
  label: string;
  icon: IconName;
  shortcut?: string;
}

export interface PaletteBlock {
  key: BlockKey;
  label: string;
  hint?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  tools: PaletteTool[];
  onOpenTool: (id: string) => void;
  actions: { label: string; hint?: string; icon: IconName; run: () => void }[];
  blocks: PaletteBlock[];
  onAddBlock: (key: BlockKey) => void;
  onAskAI: (query: string) => void;
}

interface Item {
  group: string;
  label: string;
  hint?: string;
  icon: IconName;
  run: () => void;
}

function fuzzy(needle: string, haystack: string): boolean {
  let index = 0;
  for (const char of needle) {
    index = haystack.indexOf(char, index);
    if (index === -1) return false;
    index += 1;
  }
  return true;
}

export function CommandPalette({
  open,
  onClose,
  tools,
  onOpenTool,
  actions,
  blocks,
  onAddBlock,
  onAskAI,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const base: Item[] = [
      ...tools.map((tool) => ({
        group: 'Tools',
        label: tool.label,
        hint: tool.shortcut,
        icon: tool.icon,
        run: () => {
          onOpenTool(tool.id);
          onClose();
        },
      })),
      ...actions.map((action) => ({
        group: 'Actions',
        label: action.label,
        hint: action.hint,
        icon: action.icon,
        run: () => {
          action.run();
          onClose();
        },
      })),
      ...blocks.map((block) => ({
        group: 'Add block',
        label: `Add ${block.label}`,
        hint: block.hint,
        icon: 'plus' as IconName,
        run: () => {
          onAddBlock(block.key);
          onClose();
        },
      })),
    ];
    const trimmed = query.trim();
    if (trimmed) {
      base.push({
        group: 'AI Co-op',
        label: `Ask AI: “${trimmed}”`,
        hint: 'Enter',
        icon: 'terminal',
        run: () => {
          onClose();
          onAskAI(trimmed);
        },
      });
    }
    if (!trimmed) return base;
    const needle = trimmed.toLowerCase();
    const filtered = base.filter((item) => fuzzy(needle, `${item.group} ${item.label}`.toLowerCase()));
    filtered.sort((a, b) => {
      const aStart = a.label.toLowerCase().startsWith(needle) ? 0 : 1;
      const bStart = b.label.toLowerCase().startsWith(needle) ? 0 : 1;
      return aStart - bStart;
    });
    return filtered;
  }, [actions, blocks, onAddBlock, onAskAI, onClose, onOpenTool, query, tools]);

  useEffect(() => {
    if (!open) return;
    if (active >= items.length) setActive(Math.max(items.length - 1, 0));
  }, [active, items.length, open]);

  if (!open) return null;

  const activeItem = Math.min(active, Math.max(items.length - 1, 0));
  const rows: { group: string; item: Item; index: number }[] = [];
  let lastGroup = '';
  items.forEach((item, index) => {
    if (item.group !== lastGroup) {
      rows.push({ group: item.group, item, index });
      lastGroup = item.group;
    } else {
      rows.push({ group: '', item, index });
    }
  });

  return (
    <div
      className="overlay overlay--palette"
      data-testid="command-palette"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cmd" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="cmd-input-row">
          <span className="cmd-icon" aria-hidden="true">
            <Icon name="search" size={16} />
          </span>
          <input
            ref={inputRef}
            id="cmd-input"
            className="cmd-input"
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((value) => (items.length ? (value + 1) % items.length : 0));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((value) => (items.length ? (value - 1 + items.length) % items.length : 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                items[activeItem]?.run();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder="Jump to a tool, run an action, add a block…"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>esc</kbd>
        </div>
        <div className="cmd-list" id="cmd-list">
          {!items.length ? (
            <div className="cmd-empty">No matches.</div>
          ) : (
            rows.map(({ group, item, index }) => (
              <div key={`${group || 'item'}-${item.label}-${index}`}>
                {group ? <div className="cmd-group">{group}</div> : null}
                <button
                  type="button"
                  className={`cmd-item${index === activeItem ? ' is-active' : ''}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => item.run()}
                >
                  <span className="cmd-item-icon" aria-hidden="true">
                    <Icon name={item.icon} size={14} />
                  </span>
                  <span className="cmd-item-label">{item.label}</span>
                  {item.hint ? <span className="cmd-item-hint">{item.hint}</span> : null}
                </button>
              </div>
            ))
          )}
        </div>
        <div className="cmd-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> run
          </span>
          <span>
            <kbd>esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
