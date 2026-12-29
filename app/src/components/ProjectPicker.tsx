import { useMemo, useState } from 'react';
import { Icon } from './Icons';

export interface PickerProject {
  id: string;
  title: string;
  active?: boolean;
  updatedAt?: number;
}

interface ProjectPickerProps {
  projects: PickerProject[];
  onOpenProject: (id: string) => void;
  onRemoveProject?: (id: string) => void;
  onOpenPath?: (path: string) => Promise<string | null>;
}

function formatDate(value?: number): string {
  if (!value) return '';
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ProjectPicker({ projects, onOpenProject, onRemoveProject, onOpenPath }: ProjectPickerProps) {
  const [query, setQuery] = useState('');
  const [pathDraft, setPathDraft] = useState('');
  const [pathBusy, setPathBusy] = useState(false);
  const [pathError, setPathError] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...projects]
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .filter(
        (project) =>
          !needle ||
          project.title.toLowerCase().includes(needle) ||
          project.id.toLowerCase().includes(needle),
      );
  }, [projects, query]);

  return (
    <div className="project-picker" data-testid="project-picker">
      <div className="project-picker-search">
        <Icon name="search" size={14} />
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search projects…"
          aria-label="Search projects"
          spellCheck={false}
        />
      </div>
      {onOpenPath && (
        <form
          className="project-picker-open"
          onSubmit={(event) => {
            event.preventDefault();
            const value = pathDraft.trim();
            if (!value || pathBusy) return;
            setPathBusy(true);
            setPathError(null);
            void onOpenPath(value)
              .then((error) => {
                if (error) setPathError(error);
                else setPathDraft('');
              })
              .finally(() => setPathBusy(false));
          }}
        >
          <input
            value={pathDraft}
            onChange={(event) => {
              setPathDraft(event.target.value);
              if (pathError) setPathError(null);
            }}
            placeholder="Open workspace folder — /path/to/my-app"
            aria-label="Workspace folder path"
            spellCheck={false}
            data-testid="workspace-path-input"
          />
          <button type="submit" disabled={!pathDraft.trim() || pathBusy} data-testid="workspace-path-open">
            {pathBusy ? 'Opening…' : 'Open folder'}
          </button>
          {pathError && (
            <p className="project-picker-path-error" role="alert">
              {pathError}
            </p>
          )}
        </form>
      )}
      <div className="project-picker-list" role="list" aria-label="All projects">
        {filtered.map((project) => (
          <div className="project-picker-item" key={project.id} role="listitem">
            <button
              type="button"
              className={`project-picker-row${project.active ? ' is-active' : ''}`}
              onClick={() => onOpenProject(project.id)}
            >
              <span className="project-picker-main">
                <span className="project-picker-title">{project.title}</span>
                <code className="project-picker-id">{project.id}</code>
              </span>
              {project.active ? (
                <span className="project-menu-current">current</span>
              ) : (
                <span className="project-picker-time">{formatDate(project.updatedAt)}</span>
              )}
            </button>
            {onRemoveProject && !project.active && (
              <button
                type="button"
                className="project-picker-remove"
                onClick={() => onRemoveProject(project.id)}
                aria-label={`Remove ${project.title}`}
                title="Remove project"
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="project-picker-empty">No projects match “{query.trim()}”.</p>
        )}
      </div>
    </div>
  );
}
