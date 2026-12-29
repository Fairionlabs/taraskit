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

const STATUS_COLOR: Record<TestSignal, string> = {
  pass: '#4f9a62',
  fail: '#d64b3c',
  stale: '#e0a52c',
};

export function Header({
  title,
  revision,
  branch,
  testStatus,
  codeStatus,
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
        <span className="brand-word">tessera</span>
        <span className="brand-tag">studio</span>
      </div>

      <div className="topbar-sep" aria-hidden="true" />
      <div className="topbar-project" aria-label="Current program">
        <span className="project-label">Program</span>
        <span className="project-name">{title}</span>
        <span className="project-rev">rev {revision}</span>
        {branch && (
          <span className="project-branch">
            <Icon name="branch" size={12} />
            {branch}
          </span>
        )}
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
          className={`topbar-btn topbar-code topbar-code--${codeStatus}`}
          onClick={() => onOpenProjectModal('editor')}
          data-testid="code-status-btn"
          title={
            codeStatus === 'ready'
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
            {codeStatus === 'ready'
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

        <div className="project-menu" ref={menuRef}>
          <button
            type="button"
            className="topbar-btn topbar-btn--ghost"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <Icon name="chevron-down" size={15} />
            <span>Project</span>
          </button>
          {menuOpen && (
            <div className="project-menu-list" role="menu">
              {item('Project Brief', 'compass', () => onOpenProjectModal('brief'))}
              {item('Config', 'lock', () => onOpenProjectModal('config'))}
              {item('Tests', 'target', () => onOpenProjectModal('tests'), (
                <span className="project-menu-dot" style={{ background: STATUS_COLOR[testStatus] }} aria-hidden="true" />
              ))}
              {item('Docs', 'book', () => onOpenProjectModal('docs'))}
              {item('History', 'history', () => onOpenProjectModal('history'))}
              {item('Production plan', 'layers', () => onOpenProjectModal('runbook'))}
              {item('Open in editor', 'code', () => onOpenProjectModal('editor'))}
              {onCopyMcpConfig && item('Copy MCP snippet', 'link', onCopyMcpConfig)}
              <div className="project-menu-divider" />
              <div className="project-menu-label">Recent</div>
              {(() => {
                const sorted = [...projects].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
                const recent = sorted.slice(0, 4);
                const active = projects.find((project) => project.active);
                if (active && !recent.some((project) => project.id === active.id)) {
                  if (recent.length >= 4) recent[3] = active;
                  else recent.push(active);
                }
                return recent.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className={`project-menu-project${project.active ? ' is-active' : ''}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProject(project.id);
                    }}
                    title={project.active ? 'Current project' : `Open ${project.title}`}
                  >
                    <span
                      className="project-menu-dot"
                      style={{ background: project.active ? 'var(--orange)' : 'rgba(255,255,255,0.18)' }}
                      aria-hidden="true"
                    />
                    <span>{project.title}</span>
                    {project.active && <span className="project-menu-current">current</span>}
                  </button>
                ));
              })()}
              {item('Open project…', 'search', () => onOpenProjectModal('projects'))}
              {item('New project', 'plus', onNewProject)}
              <div className="project-menu-divider" />
              {item('Export .tsr', 'download', onExport)}
              {item('Reset program', 'reset', onReset)}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
