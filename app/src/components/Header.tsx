import { useEffect, useRef, useState } from 'react';
import type { CodeStatus } from '../lib/code';
import type { ProjectModal, TestSignal } from '../types';
import { Icon, LogoMark } from './Icons';

interface HeaderProps {
  title: string;
  revision: number;
  branch?: string;
  testStatus: TestSignal;
  codeStatus: CodeStatus;
  /** Files edited in app/ outside the blueprint since the last aligned snapshot. */
  codeDrift?: number;
  coopOpen: boolean;
  onOpenPalette?: () => void;
  projects: { id: string; title: string; active: boolean; updatedAt?: number }[];
  onToggleCoop: () => void;
  onOpenProjectModal: (modal: ProjectModal) => void;
  onOpenProject: (id: string) => void;
  onNewProject: () => void;
  onExport: () => void;
  onReset: () => void;
  onCopyMcpConfig?: () => void;
}

export function Header({
  title,
  revision,
  branch,
  testStatus,
  codeStatus,
  codeDrift = 0,
  coopOpen,
  onOpenPalette,
  projects,
  onToggleCoop,
  onOpenProjectModal,
  onOpenProject,
  onNewProject,
  onExport,
  onReset,
  onCopyMcpConfig,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const item = (label: string, icon: Parameters<typeof Icon>[0]['name'], onClick: () => void, extra?: React.ReactNode) => (
    <button
      type="button"
      onClick={() => {
        setMenuOpen(false);
        setProjectQuery('');
        onClick();
      }}
    >
      <Icon name={icon} size={14} />
      <span>{label}</span>
      {extra}
    </button>
  );

  return (
    <header className="topbar">
      <div className="brand">
        <LogoMark size={30} />
        <span className="brand-word">taraskit</span>
        <span className="brand-tag">studio</span>
      </div>

      <div className="topbar-sep" aria-hidden="true" />
      <div className="project-switch" ref={menuRef}>
        <button
          type="button"
          className="project-switch-btn topbar-project"
          onClick={() => {
            setMenuOpen((open) => !open);
            setProjectQuery('');
          }}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Switch project"
          title="Switch project"
        >
          <span className="project-label">Program</span>
          <span className="project-name">{title}</span>
          <span className="project-rev">rev {revision}</span>
          {branch && (
            <span className="project-branch">
              <Icon name="branch" size={12} />
              {branch}
            </span>
          )}
          <Icon name="chevron-down" size={14} />
        </button>
        {menuOpen && (() => {
          const query = projectQuery.trim().toLowerCase();
          const sorted = [...projects].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
          const filtered = sorted.filter(
            (project) => !query || project.title.toLowerCase().includes(query) || project.id.toLowerCase().includes(query),
          );
          return (
            <div className="project-popover project-menu-list" role="menu" aria-label="Switch project">
              <div className="project-popover-search">
                <input
                  className="project-popover-search-input"
                  placeholder="Search projects"
                  aria-label="Search projects"
                  value={projectQuery}
                  onChange={(event) => setProjectQuery(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="project-menu-label">Projects</div>
              {filtered.length ? (
                filtered.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className={`project-popover-item project-menu-project${project.active ? ' is-active' : ''}`}
                    onClick={() => {
                      setMenuOpen(false);
                      setProjectQuery('');
                      onOpenProject(project.id);
                    }}
                    title={project.active ? 'Current project' : `Open ${project.title}`}
                  >
                    <span
                      className="project-menu-dot"
                      style={{ background: project.active ? 'var(--orange)' : 'rgba(255,255,255,0.18)' }}
                      aria-hidden="true"
                    />
                    <span className="item-title">{project.title}</span>
                    {project.active ? <span className="project-menu-current">current</span> : null}
                  </button>
                ))
              ) : (
                <div className="cmd-empty">No projects match.</div>
              )}
              <button
                type="button"
                className="project-popover-item project-popover-new"
                onClick={() => {
                  setMenuOpen(false);
                  setProjectQuery('');
                  onNewProject();
                }}
              >
                <Icon name="plus" size={14} />
                <span className="item-title">New project</span>
                <span className="item-meta">brief first</span>
              </button>
              <div className="project-popover-divider" />
              {item('Open project…', 'search', () => onOpenProjectModal('projects'))}
              {onCopyMcpConfig && item('Copy MCP snippet', 'link', onCopyMcpConfig)}
              {item('Export .tsr', 'download', onExport)}
              {item('Reset program', 'reset', onReset)}
            </div>
          );
        })()}
      </div>
      <div className="topbar-spacer" aria-hidden="true" />

      <div className="topbar-actions">
        <span className="engine-pill" title="Scripted stand-in for a Cloudflare Workers AI model." aria-label="AI engine: Cloudflare Workers AI, scripted">
          <span className="engine-dot" aria-hidden="true" />
          <span className="engine-name">Cloudflare Workers AI</span>
          <span className="engine-scripted">scripted</span>
        </span>

        <button
          type="button"
          className={`topbar-btn topbar-tests topbar-tests--${testStatus}`}
          onClick={() => onOpenProjectModal('tests')}
          title="Open tests"
          aria-label="Open tests"
        >
          <span className={`topbar-test-dot topbar-test-dot--${testStatus}`} aria-hidden="true" />
          <span className="topbar-btn-label">Tests</span>
        </button>

        <button
          type="button"
          className={`topbar-btn topbar-code topbar-code--${codeStatus === 'ready' && codeDrift > 0 ? 'drift' : codeStatus}`}
          onClick={() => onOpenProjectModal('editor')}
          data-testid="code-status-btn"
          title={
            codeStatus === 'ready' && codeDrift > 0
              ? `Code edited outside the blueprint · ${codeDrift} file${codeDrift === 1 ? '' : 's'} changed since the last aligned snapshot — open the code view to reconcile or accept`
              : codeStatus === 'ready'
                ? 'App code is generated and aligned — open the code view'
                : codeStatus === 'stale'
                  ? 'Blueprint changed since the app was scaffolded — run /code in AI Co-op to align them'
                  : codeStatus === 'generating'
                    ? 'The builder agent is scaffolding the app code'
                    : codeStatus === 'error'
                      ? 'Code generation failed — run /code in AI Co-op to try again'
                      : 'Code not generated yet — run /code in AI Co-op to scaffold the whole app'
          }
        >
          <Icon name="code" size={14} />
          <span className="topbar-btn-label">
            {codeStatus === 'ready' && codeDrift > 0
              ? `Code drift · ${codeDrift}`
              : codeStatus === 'ready'
                ? 'View code'
                : codeStatus === 'stale'
                  ? 'Code not aligned'
                  : codeStatus === 'generating'
                    ? 'Scaffolding code…'
                    : codeStatus === 'error'
                      ? 'Code generation failed'
                      : 'Code not generated'}
          </span>
        </button>

        <button
          type="button"
          className={`topbar-btn topbar-btn--coop${coopOpen ? ' is-active' : ''}`}
          onClick={onToggleCoop}
          aria-pressed={coopOpen}
          aria-label="Open the AI Co-op terminal"
          title="AI Co-op — add blocks, define functionality, see the AI think"
        >
          <Icon name="code" size={15} />
          <span className="topbar-btn-label">AI Co-op</span>
        </button>

        {onOpenPalette && (
          <button
            type="button"
            className="topbar-btn topbar-kbd"
            onClick={onOpenPalette}
            title="Command palette (⌘K)"
            aria-label="Open command palette"
          >
            <kbd>⌘</kbd>
            <kbd>K</kbd>
          </button>
        )}

      </div>
    </header>
  );
}
