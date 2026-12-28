import { useMemo, useState, type FormEvent } from 'react';
import type { ConfigEnv, ConfigItem } from '../types';
import { Icon } from './Icons';

interface ConfigSectionProps {
  items: ConfigItem[];
  onUpdate: (id: string, next: Partial<ConfigItem>) => void;
  onRemove: (id: string) => void;
  onAdd: (item: Omit<ConfigItem, 'id' | 'origin' | 'edited'>) => void;
}

const ENVS: ConfigEnv[] = ['production', 'preview', 'local'];
const ENV_LABEL: Record<ConfigEnv, string> = {
  production: 'Production',
  preview: 'Preview',
  local: 'Local',
};

interface Draft {
  key: string;
  provider: string;
  env: ConfigEnv;
  note: string;
}

const EMPTY_DRAFT: Draft = { key: '', provider: '', env: 'production', note: '' };

export function ConfigSection({ items, onUpdate, onRemove, onAdd }: ConfigSectionProps) {
  const [filter, setFilter] = useState<'all' | ConfigEnv>('all');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  const [values, setValues] = useState<Record<string, string>>({});

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.env === filter)),
    [items, filter],
  );
  const generated = items.filter((item) => item.origin === 'generated').length;
  const custom = items.filter((item) => item.origin === 'custom').length;

  const submitAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const key = draft.key.trim();
    if (!key) return;
    onAdd({
      key: key.toUpperCase().replace(/\s+/g, '_').slice(0, 64),
      provider: draft.provider.trim() || 'Custom',
      env: draft.env,
      note: draft.note.trim(),
    });
    setDraft(EMPTY_DRAFT);
  };

  const startEdit = (item: ConfigItem) => {
    setEditingId(item.id);
    setEditDraft({ key: item.key, provider: item.provider, env: item.env, note: item.note });
  };

  const saveEdit = (id: string) => {
    const key = editDraft.key.trim();
    if (!key) return;
    onUpdate(id, {
      key: key.toUpperCase().replace(/\s+/g, '_').slice(0, 64),
      provider: editDraft.provider.trim() || 'Custom',
      env: editDraft.env,
      note: editDraft.note.trim(),
      edited: true,
    });
    setEditingId(null);
  };

  return (
    <div className="config-page" aria-label="Environment and service configuration">
      <div className="config-toolbar">
        <div className="config-filters" role="group" aria-label="Filter by environment">
          <button
            type="button"
            className={filter === 'all' ? 'is-active' : ''}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          {ENVS.map((env) => (
            <button
              key={env}
              type="button"
              className={filter === env ? 'is-active' : ''}
              aria-pressed={filter === env}
              onClick={() => setFilter(env)}
            >
              {ENV_LABEL[env]}
            </button>
          ))}
        </div>
        <span className="config-sub">
          {items.length} item{items.length === 1 ? '' : 's'} · {generated} AI · {custom} custom
        </span>
      </div>

      <ul className="config-list">
        {visible.map((item) => {
          if (editingId === item.id) {
            return (
              <li className="config-item config-item--editing" key={item.id}>
                <div className="config-edit-grid">
                  <label>
                    <span>Key</span>
                    <input
                      value={editDraft.key}
                      onChange={(event) => setEditDraft({ ...editDraft, key: event.target.value })}
                      aria-label="Config key"
                    />
                  </label>
                  <label>
                    <span>Provider</span>
                    <input
                      value={editDraft.provider}
                      onChange={(event) => setEditDraft({ ...editDraft, provider: event.target.value })}
                      aria-label="Provider or service"
                    />
                  </label>
                  <label>
                    <span>Env</span>
                    <select
                      value={editDraft.env}
                      onChange={(event) => setEditDraft({ ...editDraft, env: event.target.value as ConfigEnv })}
                      aria-label="Environment"
                    >
                      {ENVS.map((env) => (
                        <option key={env} value={env}>
                          {ENV_LABEL[env]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Note</span>
                    <input
                      value={editDraft.note}
                      onChange={(event) => setEditDraft({ ...editDraft, note: event.target.value })}
                      aria-label="Note"
                    />
                  </label>
                  <label>
                    <span>Value</span>
                    <input
                      type="password"
                      placeholder="never stored"
                      value={values[item.id] ?? ''}
                      onChange={(event) => setValues({ ...values, [item.id]: event.target.value })}
                      aria-label="Secret value"
                    />
                  </label>
                  <div className="config-edit-actions">
                    <button type="button" onClick={() => saveEdit(item.id)}>
                      <Icon name="check" size={13} />
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingId(null)}>
                      <Icon name="x" size={13} />
                      Cancel
                    </button>
                  </div>
                </div>
              </li>
            );
          }
          return (
            <li className={`config-item origin-${item.origin}`} key={item.id} data-config-id={item.id}>
              <span className="config-item-key">
                <code>{item.key}</code>
              </span>
              <span className="config-item-provider">{item.provider}</span>
              <span className="config-item-note" title={item.note}>
                {item.note}
              </span>
              <span className={`config-item-env env-${item.env}`}>{ENV_LABEL[item.env]}</span>
              <span className="config-item-origin">
                {item.origin === 'custom' ? 'custom' : item.edited ? 'edited' : 'AI'}
              </span>
              <span className="config-item-value">{values[item.id] ? '••••••••' : 'not set'}</span>
              <span className="config-item-actions">
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  aria-label={`Edit ${item.key}`}
                  title="Edit this config item"
                >
                  <Icon name="sliders" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${item.key}`}
                  title="Remove this config item"
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            </li>
          );
        })}
        {visible.length === 0 && <li className="config-empty">No config items for this environment yet.</li>}
      </ul>

      <form className="config-add" onSubmit={submitAdd}>
        <Icon name="plus" size={13} />
        <input
          value={draft.key}
          onChange={(event) => setDraft({ ...draft, key: event.target.value })}
          placeholder="NEW_KEY"
          aria-label="New config key"
          spellCheck={false}
        />
        <input
          value={draft.provider}
          onChange={(event) => setDraft({ ...draft, provider: event.target.value })}
          placeholder="Provider / service"
          aria-label="Provider or service"
        />
        <select
          value={draft.env}
          onChange={(event) => setDraft({ ...draft, env: event.target.value as ConfigEnv })}
          aria-label="Environment for new config"
        >
          {ENVS.map((env) => (
            <option key={env} value={env}>
              {ENV_LABEL[env]}
            </option>
          ))}
        </select>
        <input
          value={draft.note}
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          placeholder="What it’s for"
          aria-label="Note for new config"
        />
        <button type="submit" disabled={!draft.key.trim()}>
          Add
        </button>
      </form>
      <p className="config-foot">
        <Icon name="info" size={12} />
        Values stay in this tab and are never saved.
      </p>
    </div>
  );
}
