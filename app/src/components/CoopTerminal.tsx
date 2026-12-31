import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { formatBytes } from '../lib/attachments';
import { COOP_COMMANDS, type CoopLine, type CoopMode } from '../lib/coop';
import type { CoopMetrics } from '../lib/orchestrator';
import type { Attachment } from '../types';
import { Icon } from './Icons';

export interface CoopTerminalProps {
  open: boolean;
  expanded: boolean;
  height: number;
  busy: boolean;
  engine: 'local' | 'scripted' | 'opencode';
  mode: CoopMode;
  metrics: CoopMetrics | null;
  lines: CoopLine[];
  attachments: Attachment[];
  links: string[];
  models: string[];
  modelPickerOpen: boolean;
  currentModel: string | null;
  onSelectModel: (model: string) => void;
  onCloseModelPicker: () => void;
  onToggleExpanded: () => void;
  onClose: () => void;
  onClear: () => void;
  onHeightChange: (height: number) => void;
  onCommand: (input: string) => void;
  onAddAttachments: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onAddLink: (url: string) => void;
  onRemoveLink: (link: string) => void;
}

const MIN_HEIGHT = 170;
const MAX_HEIGHT = 620;
const WIN_KEY = 'taraskit:coop-window:v1';

interface WinRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Suggestion {
  value: string;
  label: string;
  hint?: string;
  description: string;
  kind: 'command' | 'model';
}

const URL_RE = /^(https?:\/\/\S+|[\w-]+(\.[\w-]+)+(\/\S*)?)$/i;

function prefixFor(kind: CoopLine['kind']): string {
  switch (kind) {
    case 'input':
      return '❯';
    case 'thinking':
      return '·';
    case 'success':
      return '✓';
    case 'error':
      return '✗';
    case 'info':
      return 'i';
    default:
      return ' ';
  }
}

function buildSuggestions(draft: string, models: string[]): Suggestion[] {
  if (!draft.startsWith('/')) return [];
  const modelMatch = draft.match(/^\/models\s+(.*)$/s);
  if (modelMatch) {
    const query = modelMatch[1].trim().toLowerCase();
    return models
      .filter((model) => !query || model.toLowerCase().includes(query))
      .slice(0, 120)
      .map((model) => ({
        value: `/models ${model}`,
        label: model,
        hint: 'model',
        description: model,
        kind: 'model' as const,
      }));
  }
  if (/\s/.test(draft)) return [];
  const query = draft.toLowerCase();
  return COOP_COMMANDS.filter((entry) => entry.command.startsWith(query)).map((entry) => ({
    value: entry.args ? `${entry.command} ` : entry.command,
    label: entry.command,
    hint: entry.args,
    description: entry.description,
    kind: 'command' as const,
  }));
}

function defaultWin(): WinRect {
  if (typeof window === 'undefined') return { x: 80, y: 60, w: 980, h: 620 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(1080, Math.max(420, vw - 120));
  const h = Math.min(660, Math.max(260, vh - 120));
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w, h };
}

function clampWin(win: WinRect): WinRect {
  if (typeof window === 'undefined') return win;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(420, Math.min(win.w, vw - 20));
  const h = Math.max(260, Math.min(win.h, vh - 20));
  const x = Math.max(-w + 200, Math.min(win.x, vw - 200));
  const y = Math.max(0, Math.min(win.y, vh - 48));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function loadWin(): WinRect {
  try {
    const raw = window.localStorage.getItem(WIN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WinRect>;
      if ([parsed.x, parsed.y, parsed.w, parsed.h].every((value) => typeof value === 'number')) {
        return clampWin(parsed as WinRect);
      }
    }
  } catch {
    // ignore corrupt window geometry
  }
  return defaultWin();
}

function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function CoopTerminal({
  open,
  expanded,
  height,
  busy,
  engine,
  mode,
  metrics,
  lines,
  attachments,
  links,
  models,
  modelPickerOpen,
  currentModel,
  onSelectModel,
  onCloseModelPicker,
  onToggleExpanded,
  onClose,
  onClear,
  onHeightChange,
  onCommand,
  onAddAttachments,
  onRemoveAttachment,
  onAddLink,
  onRemoveLink,
}: CoopTerminalProps) {
  const [draft, setDraft] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [suppressSuggest, setSuppressSuggest] = useState(false);
  const [pickerFilter, setPickerFilter] = useState('');
  const [pickerIndex, setPickerIndex] = useState(0);
  const [win, setWin] = useState<WinRect>(() => (typeof window === 'undefined' ? defaultWin() : loadWin()));
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickerFilterRef = useRef<HTMLInputElement>(null);
  const pickerListRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [lines, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WIN_KEY, JSON.stringify(win));
    } catch {
      // geometry persistence is best-effort
    }
  }, [win]);

  useEffect(() => {
    if (expanded) setWin((previous) => clampWin(previous));
  }, [expanded]);

  useEffect(() => {
    if (!modelPickerOpen) return;
    setPickerFilter('');
    setPickerIndex(0);
    const timer = window.setTimeout(() => pickerFilterRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [modelPickerOpen]);

  useEffect(() => {
    if (!modelPickerOpen) return;
    const node = pickerListRef.current?.querySelector<HTMLElement>(`[data-picker-index="${pickerIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [modelPickerOpen, pickerIndex, pickerFilter]);

  if (!open) return null;

  const suggestions = suppressSuggest || modelPickerOpen ? [] : buildSuggestions(draft, models);
  const showSuggestions = suggestions.length > 0;
  const activeSuggest = Math.min(suggestIndex, Math.max(0, suggestions.length - 1));

  const filteredModels = models.filter(
    (model) => !pickerFilter.trim() || model.toLowerCase().includes(pickerFilter.trim().toLowerCase()),
  );
  const activePicker = Math.min(pickerIndex, Math.max(0, filteredModels.length - 1));

  const closePicker = () => {
    setPickerFilter('');
    setPickerIndex(0);
    onCloseModelPicker();
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const pickModel = (model: string) => {
    setPickerFilter('');
    setPickerIndex(0);
    onSelectModel(model);
  };

  const acceptSuggestion = (suggestion: Suggestion) => {
    setDraft(suggestion.value);
    setSuggestIndex(0);
    setHistoryIndex(null);
    // Selecting a model or a complete command runs on the next Enter; `/models ` stays open for model suggestions.
    setSuppressSuggest(suggestion.kind === 'model' || !suggestion.value.endsWith(' '));
    inputRef.current?.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setHistory((previous) => [text, ...previous].slice(0, 40));
    setHistoryIndex(null);
    setDraft('');
    setSuppressSuggest(false);
    setSuggestIndex(0);
    onCommand(text);
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const files = event.clipboardData.files;
    if (files?.length) {
      event.preventDefault();
      onAddAttachments(files);
      return;
    }
    const text = event.clipboardData.getData('text/plain').trim();
    if (text && !text.includes('\n') && URL_RE.test(text)) {
      event.preventDefault();
      onAddLink(text);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer.files?.length) {
      onAddAttachments(event.dataTransfer.files);
      return;
    }
    const text = event.dataTransfer.getData('text/plain').trim();
    if (text && URL_RE.test(text)) onAddLink(text);
  };

  const startDockResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (expanded) return;
    event.preventDefault();
    dragRef.current = { startY: event.clientY, startHeight: height };
    const onMove = (move: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, drag.startHeight + (drag.startY - move.clientY)));
      onHeightChange(next);
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startWindowDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!expanded) return;
    const target = event.target as HTMLElement;
    if (target.closest('button')) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const rect = win;
    const onMove = (move: PointerEvent) => {
      setWin(clampWin({ ...rect, x: rect.x + (move.clientX - startX), y: rect.y + (move.clientY - startY) }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startWindowResize = (event: ReactPointerEvent<HTMLDivElement>, axis: 'x' | 'y' | 'xy') => {
    if (!expanded) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const rect = win;
    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - startX;
      const dy = move.clientY - startY;
      setWin(
        clampWin({
          ...rect,
          w: axis === 'y' ? rect.w : rect.w + dx,
          h: axis === 'x' ? rect.h : rect.h + dy,
        }),
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    // Terminal keys: Ctrl+L clears the transcript, Ctrl+C clears the input line.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      onClear();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
      if (draft) {
        event.preventDefault();
        setDraft('');
        setSuppressSuggest(true);
        setHistoryIndex(null);
      }
      return;
    }
    if (showSuggestions) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSuggestIndex((activeSuggest + 1) % suggestions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSuggestIndex((activeSuggest - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        acceptSuggestion(suggestions[activeSuggest]);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const active = suggestions[activeSuggest];
        const exact = active.kind === 'command' && draft.trim() === active.label;
        const needsArgs = active.kind === 'command' && Boolean(active.hint?.trim().startsWith('<'));
        // A complete command with no required args runs on Enter; partials/required-args complete first.
        if (exact && !needsArgs) {
          event.currentTarget.form?.requestSubmit();
          return;
        }
        acceptSuggestion(active);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setSuppressSuggest(true);
        return;
      }
    }
    // OpenCode-style: Tab toggles build/plan mode when the command palette is closed.
    if (event.key === 'Tab') {
      event.preventDefault();
      onCommand(mode === 'plan' ? '/build' : '/plan');
      return;
    }
    if (event.key === 'ArrowUp' && history.length) {
      event.preventDefault();
      const next = historyIndex === null ? 0 : Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(next);
      setDraft(history[next]);
      setSuppressSuggest(false);
    } else if (event.key === 'ArrowDown' && historyIndex !== null) {
      event.preventDefault();
      if (historyIndex === 0) {
        setHistoryIndex(null);
        setDraft('');
      } else {
        const next = historyIndex - 1;
        setHistoryIndex(next);
        setDraft(history[next]);
      }
      setSuppressSuggest(false);
    }
  };

  const handlePickerKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setPickerIndex(Math.min(Math.max(0, filteredModels.length - 1), activePicker + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setPickerIndex(Math.max(0, activePicker - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const model = filteredModels[activePicker];
      if (model) pickModel(model);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePicker();
    }
  };

  const modelLabel = metrics?.provider && metrics?.model
    ? `${metrics.provider}/${metrics.model}`
    : metrics?.model ?? 'opencode default';

  return (
    <section
      className={`coop-terminal${expanded ? ' is-expanded' : ''}${busy ? ' is-busy' : ''}${mode === 'plan' ? ' is-plan' : ''}`}
      style={expanded ? { left: win.x, top: win.y, width: win.w, height: win.h } : { height }}
      aria-label="AI Co-op terminal"
      data-testid="coop-terminal"
      onPaste={handlePaste}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      {!expanded && (
        <div
          className="coop-resize"
          onPointerDown={startDockResize}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize AI Co-op terminal"
          title="Drag to resize"
        />
      )}
      {expanded && (
        <>
          <div className="coop-win-resize coop-win-resize--e" onPointerDown={(event) => startWindowResize(event, 'x')} />
          <div className="coop-win-resize coop-win-resize--s" onPointerDown={(event) => startWindowResize(event, 'y')} />
          <div className="coop-win-resize coop-win-resize--se" onPointerDown={(event) => startWindowResize(event, 'xy')} />
        </>
      )}
      <header className="coop-head" onPointerDown={startWindowDrag} title={expanded ? 'Drag to move the window' : undefined}>
        <span className="coop-title">
          <span className={`coop-dot${busy ? ' is-busy' : ''}`} aria-hidden="true" />
          AI Co-op
          <span
            className="coop-engine"
            title={
              engine === 'local'
                ? 'No orchestrator running — local scripted engine'
                : engine === 'opencode'
                  ? 'Orchestrator connected — OpenCode agent'
                  : 'Orchestrator connected — scripted mode'
            }
          >
            {engine === 'opencode' ? 'OpenCode' : engine === 'scripted' ? 'Orchestrator · scripted' : 'Local'}
          </span>
          <button
            type="button"
            className={`coop-mode coop-mode--${mode}`}
            data-testid="coop-mode-toggle"
            onClick={() => onCommand(mode === 'plan' ? '/build' : '/plan')}
            title={
              mode === 'plan'
                ? 'Plan mode — read-only. Click or press Tab to switch to build mode (/build)'
                : 'Build mode — changes apply. Click or press Tab to switch to plan mode (/plan)'
            }
            aria-label={`Switch to ${mode === 'plan' ? 'build' : 'plan'} mode`}
            aria-pressed={mode === 'plan'}
          >
            <Icon name={mode === 'plan' ? 'compass' : 'code'} size={11} />
            {mode === 'plan' ? 'Plan' : 'Build'}
          </button>
        </span>
        <div className="coop-head-actions">
          <button
            type="button"
            className="coop-icon-btn"
            onClick={onToggleExpanded}
            aria-label={expanded ? 'Dock AI Co-op to the bottom' : 'Expand AI Co-op to a window'}
            title={expanded ? 'Dock to bottom' : 'Expand to a window'}
          >
            <Icon name={expanded ? 'collapse' : 'expand'} size={14} />
          </button>
          <button type="button" className="coop-icon-btn" onClick={onClose} aria-label="Close AI Co-op" title="Close">
            <Icon name="x" size={14} />
          </button>
        </div>
      </header>

      <div className="coop-body" ref={bodyRef} role="log" aria-live="polite">
        {lines.map((line) => (
          <div className={`coop-line coop-line--${line.kind}`} key={line.id}>
            <span className="coop-prefix" aria-hidden="true">
              {prefixFor(line.kind)}
            </span>
            <span className="coop-text">{line.text}</span>
          </div>
        ))}
      </div>

      {(attachments.length > 0 || links.length > 0) && (
        <div className="coop-context" aria-label="Co-op context">
          {attachments.map((entry) => (
            <span className="attach-chip" key={entry.id} title={`${entry.name} · ${formatBytes(entry.size)}`}>
              {entry.dataUrl ? (
                <img src={entry.dataUrl} alt="" className="attach-thumb" />
              ) : (
                <span className="attach-icon" aria-hidden="true">
                  <Icon name="book" size={11} />
                </span>
              )}
              <span className="attach-name">{entry.name}</span>
              <button type="button" onClick={() => onRemoveAttachment(entry.id)} aria-label={`Remove ${entry.name}`}>
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
          {links.map((link) => (
            <span className="hint-link-chip coop-link-chip" key={link}>
              <span>{link.replace(/^https?:\/\//, '')}</span>
              <button type="button" onClick={() => onRemoveLink(link)} aria-label={`Remove ${link} link`}>
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="coop-input-wrap">
        {showSuggestions && (
          <div
            className="coop-suggest"
            id="coop-suggest-list"
            role="listbox"
            aria-label="Command suggestions"
            data-testid="coop-suggest"
          >
            {suggestions.map((suggestion, index) => (
              <button
                key={`${suggestion.kind}:${suggestion.value}`}
                type="button"
                role="option"
                aria-selected={index === activeSuggest}
                className={`coop-suggest-item${index === activeSuggest ? ' is-active' : ''}`}
                onMouseEnter={() => setSuggestIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => acceptSuggestion(suggestion)}
              >
                <span className="coop-suggest-label">{suggestion.label}</span>
                {suggestion.hint && <span className="coop-suggest-hint">{suggestion.hint}</span>}
                {suggestion.kind === 'command' && <span className="coop-suggest-desc">{suggestion.description}</span>}
              </button>
            ))}
          </div>
        )}

        {modelPickerOpen && (
          <div className="coop-picker" role="dialog" aria-label="Select model" data-testid="coop-model-picker">
            <div className="coop-picker-head">
              <span className="coop-picker-title">Models</span>
              <span className="coop-picker-count">
                {filteredModels.length} / {models.length}
              </span>
              <button type="button" className="coop-icon-btn" onClick={closePicker} aria-label="Close model picker">
                <Icon name="x" size={12} />
              </button>
            </div>
            <input
              ref={pickerFilterRef}
              className="coop-picker-filter"
              value={pickerFilter}
              onChange={(event) => {
                setPickerFilter(event.target.value);
                setPickerIndex(0);
              }}
              onKeyDown={handlePickerKeyDown}
              placeholder="Filter models…"
              aria-label="Filter models"
              spellCheck={false}
              autoComplete="off"
            />
            <div className="coop-picker-list" ref={pickerListRef} role="listbox" aria-label="Available models">
              {filteredModels.map((model, index) => (
                <button
                  key={model}
                  type="button"
                  role="option"
                  aria-selected={index === activePicker}
                  data-picker-index={index}
                  className={`coop-picker-item${index === activePicker ? ' is-active' : ''}${model === currentModel ? ' is-current' : ''}`}
                  onMouseEnter={() => setPickerIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pickModel(model)}
                >
                  <span className="coop-picker-model">{model}</span>
                  {model === currentModel && <span className="coop-picker-tag">current</span>}
                </button>
              ))}
              {filteredModels.length === 0 && (
                <div className="coop-picker-empty">No models match “{pickerFilter.trim()}”.</div>
              )}
            </div>
          </div>
        )}

        <form className="coop-form" onSubmit={submit}>
          <button
            type="button"
            className="coop-attach"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach files or images"
            title="Attach files or images — or paste / drop them here"
          >
            <Icon name="link" size={14} />
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,.pdf,.md,.txt,.csv,.json,.yaml,.yml,.toml,.html,.ts,.tsx,.js,.jsx,.py,.rb,.go,.rs,.java,.css,.scss"
            onChange={(event) => {
              if (event.target.files?.length) onAddAttachments(event.target.files);
              event.target.value = '';
            }}
            aria-label="Upload files to AI Co-op"
            hidden
          />
          <span className={`coop-prompt coop-prompt--${mode}`} aria-hidden="true">
            {mode} ❯
          </span>
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setSuppressSuggest(false);
              setSuggestIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              mode === 'plan'
                ? 'Ask for a plan or analysis… (/build to edit)'
                : 'Type a command or ask for a change… (/help · Tab toggles mode)'
            }
            aria-label="AI Co-op command"
            spellCheck={false}
            autoComplete="off"
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls="coop-suggest-list"
          />
          <button type="submit" className="coop-send" disabled={busy || !draft.trim()} aria-label="Run command">
            {busy ? <span className="spinner spinner--small" aria-hidden="true" /> : <Icon name="arrow-right" size={14} />}
          </button>
        </form>
      </div>

      <div className="coop-status" aria-label="Session status" data-testid="coop-status">
        <span className={`coop-status-mode coop-status-mode--${mode}`}>{mode}</span>
        <span className="coop-status-item">
          {engine === 'opencode' ? 'OpenCode' : engine === 'scripted' ? 'Orchestrator · scripted' : 'local'}
        </span>
        <span className="coop-status-item">{metrics ? modelLabel : 'no model yet'}</span>
        {metrics && (
          <>
            <span className="coop-status-item">agent {metrics.agent}</span>
            <span className="coop-status-item">
              ↑{compactNumber(metrics.tokensIn)} ↓{compactNumber(metrics.tokensOut)}
            </span>
            <span className="coop-status-item">${metrics.cost.toFixed(4)}</span>
            <span className="coop-status-item">
              ctx {compactNumber(metrics.contextTokens)}
              {metrics.contextLimit ? `/${compactNumber(metrics.contextLimit)}` : ''}
            </span>
            <span className="coop-status-item">steps {metrics.steps}</span>
          </>
        )}
      </div>
    </section>
  );
}
