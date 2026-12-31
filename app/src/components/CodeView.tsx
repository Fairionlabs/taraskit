import { useEffect, useMemo, useRef, useState } from 'react';
import { highlightLine } from '../lib/highlight';
import type { MisalignmentView } from '../lib/alignment';
import type { CodeFile, CodeManifest, CodeStatus } from '../lib/code';
import { hashSource, type PseudocodeEntry, type PseudocodeMap } from '../lib/pseudocode';
import type { BlockKey, CompiledProgram } from '../types';
import { Icon } from './Icons';

interface CodeViewProps {
  program: CompiledProgram;
  previousProgram: CompiledProgram | null;
  selectedBlock: BlockKey | null;
  onCopied: () => void;
  codeStatus?: CodeStatus;
  codeManifest?: CodeManifest;
  codeFiles?: CodeFile[];
  pseudocode?: PseudocodeMap;
  onGeneratePseudocode?: (file: string, content: string) => Promise<PseudocodeEntry | null>;
  focusBlock?: { blockId: string; at: number; view?: 'blueprint' | 'app' } | null;
  misalignment?: MisalignmentView | null;
  /** Files edited in app/ outside the blueprint since the last aligned snapshot. */
  drift?: { files: string[] } | null;
  onAcceptDrift?: () => void;
  driftBusy?: boolean;
  onSelectBlock?: (blockId: BlockKey) => void;
  onFocusBlock?: (blockId: BlockKey, view?: 'blueprint' | 'app') => void;
}

function blockCode(lines: { text: string; blockId?: BlockKey }[], blockId: BlockKey): string {
  return lines
    .filter((line) => line.blockId === blockId)
    .map((line) => line.text)
    .join('\n');
}

/** Collapse a block's code locations into one chip per file (ranges joined). */
function groupLocations(locations: { file: string; start: number; end: number }[]): { file: string; ranges: string[] }[] {
  const map = new Map<string, string[]>();
  locations.forEach((location) => {
    const ranges = map.get(location.file) ?? [];
    ranges.push(location.start === location.end ? `${location.start}` : `${location.start}–${location.end}`);
    map.set(location.file, ranges);
  });
  return [...map.entries()].map(([file, ranges]) => ({ file, ranges }));
}

const VISIBLE_LOCATION_CHIPS = 6;

function statusTitle(status: CodeStatus): string {
  switch (status) {
    case 'generating':
      return 'Scaffolding app code…';
    case 'ready':
      return 'App code generated';
    case 'stale':
      return 'Code not aligned';
    case 'error':
      return 'Code generation failed';
    default:
      return 'Code not generated';
  }
}

function statusDetail(status: CodeStatus, manifest: CodeManifest | undefined): string {
  switch (status) {
    case 'generating':
      return 'The builder agent is scaffolding the whole app from this blueprint and the selected design.';
    case 'ready': {
      const count = manifest?.files.length ?? 0;
      const when = manifest?.generatedAt ? new Date(manifest.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return `${count} file${count === 1 ? '' : 's'} generated${when ? ` at ${when}` : ''}${manifest?.agent ? ` by ${manifest.agent}` : ''}. Blueprint and app code are aligned.`;
    }
    case 'stale':
      return 'The blueprint or design changed since the app was scaffolded. Run /code in AI Co-op to scaffold the latest version as one project.';
    case 'error':
      return manifest?.message || 'The builder did not finish writing app files. Run /code in AI Co-op to try again.';
    default:
      return 'This is the program blueprint (taraskit.tsr), not the app’s source files. Run /code in AI Co-op to scaffold the whole app — UI, Worker API and MCP files — from this blueprint and the selected design.';
  }
}

export function CodeView({
  program,
  previousProgram,
  selectedBlock,
  onCopied,
  codeStatus = 'none',
  codeManifest,
  codeFiles = [],
  pseudocode,
  onGeneratePseudocode,
  focusBlock = null,
  misalignment = null,
  drift = null,
  onAcceptDrift,
  driftBusy = false,
  onSelectBlock,
  onFocusBlock,
}: CodeViewProps) {
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<'blueprint' | 'app'>('blueprint');
  const [selectedFile, setSelectedFile] = useState('');
  const [locationsExpanded, setLocationsExpanded] = useState(false);
  const [showPseudocode, setShowPseudocode] = useState(false);
  const [pseudocodeBusy, setPseudocodeBusy] = useState(false);
  const [pseudocodeError, setPseudocodeError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const appScrollRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const gitStatus = useMemo(() => {
    if (!previousProgram) return program.lines.map(() => 'committed' as const);
    const previousHeaders = new Set(previousProgram.lines.filter((line) => !line.blockId).map((line) => line.text));
    const previousBlocks = new Map(
      previousProgram.blocks.map((block) => [block.id, blockCode(previousProgram.lines, block.id)]),
    );
    return program.lines.map((line): 'committed' | 'uncommitted' => {
      if (line.blockId) {
        return previousBlocks.get(line.blockId) === blockCode(program.lines, line.blockId) ? 'committed' : 'uncommitted';
      }
      return previousHeaders.has(line.text) ? 'committed' : 'uncommitted';
    });
  }, [program, previousProgram]);
  const uncommittedCount = gitStatus.filter((status) => status === 'uncommitted').length;

  useEffect(() => {
    if (!codeFiles.length) {
      setView('blueprint');
      setSelectedFile('');
      return;
    }
    if (!selectedFile || !codeFiles.some((file) => file.path === selectedFile)) {
      setSelectedFile(codeFiles[0].path);
    }
  }, [codeFiles, selectedFile]);

  const focusLocations = focusBlock ? codeManifest?.blockMap?.[focusBlock.blockId] ?? [] : [];
  const locationGroups = groupLocations(focusLocations);

  useEffect(() => {
    setLocationsExpanded(false);
  }, [focusBlock?.blockId, focusBlock?.at]);

  // Jump into the generated app code at the block's locations when opened from the inspector.
  // Stale (not aligned) code still opens — it is the last generated code.
  useEffect(() => {
    if (!focusBlock) return;
    if (focusBlock.view === 'blueprint') {
      setView('blueprint');
      return;
    }
    if (!codeFiles.length) return;
    if (codeStatus !== 'ready' && codeStatus !== 'stale' && codeStatus !== 'generating') return;
    const locations = codeManifest?.blockMap?.[focusBlock.blockId] ?? [];
    if (!locations.length) {
      setView('app');
      return;
    }
    setView('app');
    setSelectedFile(locations[0].file);
  }, [focusBlock, codeStatus, codeManifest, codeFiles]);

  useEffect(() => {
    if (view !== 'app') return;
    const container = appScrollRef.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>('.app-code-line.is-highlighted');
    if (!row) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({
      top: Math.max(0, row.offsetTop - container.clientHeight / 2 + 24),
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [view, selectedFile, focusBlock, codeFiles]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !selectedBlock || view !== 'blueprint') return;
    const row = container.querySelector<HTMLElement>('.code-row.is-highlighted');
    if (!row) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({
      top: Math.max(0, row.offsetTop - container.clientHeight / 2 + 24),
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [selectedBlock, program.revision, view]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const activeFile = codeFiles.find((file) => file.path === selectedFile) ?? codeFiles[0];
  const activeContent = activeFile?.content ?? '';
  const activeHash = hashSource(activeContent);
  const pseudocodeEntry = activeFile ? pseudocode?.[activeFile.path] : undefined;
  const pseudocodeStale = Boolean(pseudocodeEntry && pseudocodeEntry.sourceHash !== activeHash);

  // Picking another file (or focusing a block) always lands on the real code first.
  useEffect(() => {
    setShowPseudocode(false);
    setPseudocodeError(null);
  }, [selectedFile, focusBlock?.at]);

  const generatePseudocodeForActive = async () => {
    if (!activeFile || pseudocodeBusy) return;
    if (!onGeneratePseudocode) {
      setPseudocodeError('Pseudocode is not available right now — reload the Studio and try again.');
      return;
    }
    const file = activeFile.path;
    setPseudocodeBusy(true);
    setPseudocodeError(null);
    try {
      const entry = await onGeneratePseudocode(file, activeFile.content ?? '');
      if (entry) setShowPseudocode(true);
      else setPseudocodeError('Could not generate pseudocode — is the orchestrator running? Try again.');
    } catch {
      setPseudocodeError('Could not generate pseudocode — is the orchestrator running? Try again.');
    } finally {
      setPseudocodeBusy(false);
    }
  };

  const togglePseudocode = () => {
    if (pseudocodeBusy) return;
    if (pseudocodeEntry) {
      setShowPseudocode((open) => !open);
      return;
    }
    void generatePseudocodeForActive();
  };

  const handleCopy = async () => {
    const text =
      view === 'app' ? (showPseudocode ? pseudocodeEntry?.text ?? '' : activeFile?.content ?? '') : program.code;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      try {
        document.execCommand('copy');
      } catch {
        // Clipboard is unavailable in this browser; the code stays selectable.
      }
      helper.remove();
    }
    setCopied(true);
    onCopied();
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="code-view" data-testid="code-view">
      <div className={`code-status code-status--${codeStatus}`} data-testid="code-status">
        <div className="code-status-copy">
          <strong>{statusTitle(codeStatus)}</strong>
          <span>{statusDetail(codeStatus, codeManifest)}</span>
        </div>
      </div>

      {drift && drift.files.length > 0 && (
        <section className="code-drift" data-testid="code-drift">
          <div className="code-drift-head">
            <strong>Code edited outside the blueprint</strong>
            <span>
              {drift.files.length} file{drift.files.length === 1 ? '' : 's'} changed since the last aligned snapshot
            </span>
          </div>
          <ul className="code-drift-files">
            {drift.files.slice(0, 12).map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
            {drift.files.length > 12 && <li className="code-drift-more">+{drift.files.length - 12} more files</li>}
          </ul>
          <p className="code-drift-note">
            The blueprint is still the source of truth. Run /code to reconcile these edits with the blueprint, or accept
            the current code as the new aligned baseline.
          </p>
          {onAcceptDrift && (
            <button type="button" className="code-drift-accept" onClick={onAcceptDrift} disabled={driftBusy}>
              {driftBusy ? 'Accepting…' : 'Accept code as baseline'}
            </button>
          )}
        </section>
      )}

      {codeStatus === 'stale' && (
        <section className="misalignment" data-testid="misalignment">
          <div className="misalignment-head">
            <strong>What changed since the last aligned code</strong>
            {misalignment ? (
              <span>
                {misalignment.lines.length} change{misalignment.lines.length === 1 ? '' : 's'}
                {misalignment.blocks.length
                  ? ` · ${misalignment.blocks.length} impacted block${misalignment.blocks.length === 1 ? '' : 's'}`
                  : ''}
              </span>
            ) : (
              <span>Checking the blueprint diff…</span>
            )}
          </div>
          {misalignment ? (
            <>
              {misalignment.blocks.length > 0 && (
                <div className="misalignment-blocks" data-testid="misalignment-blocks">
                  <span className="misalignment-label">Impacted blocks</span>
                  {misalignment.blocks.map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      className="misalignment-block"
                      data-impacted-block={block.id}
                      title={`${block.kind} · ${block.areas.join(', ')}`}
                      onClick={() => {
                        onSelectBlock?.(block.id);
                        onFocusBlock?.(block.id, 'app');
                      }}
                    >
                      <span className="misalignment-dot" aria-hidden="true" />
                      {block.name}
                      <code>{block.id}</code>
                    </button>
                  ))}
                </div>
              )}
              {misalignment.areas.length > 0 && (
                <div className="misalignment-areas" aria-label="Changed blueprint areas">
                  {misalignment.areas.map((area) => (
                    <code key={area}>{area}</code>
                  ))}
                </div>
              )}
              <ul className="misalignment-lines">
                {misalignment.lines.slice(0, 12).map((line, index) => (
                  <li key={`${index}-${line}`}>{line}</li>
                ))}
                {misalignment.lines.length > 12 && (
                  <li className="misalignment-more">+{misalignment.lines.length - 12} more changes</li>
                )}
              </ul>
            </>
          ) : (
            <p className="misalignment-empty">
              The blueprint moved on since the last scaffold. Run /code in AI Co-op (or `taraskit code`) to align the app.
            </p>
          )}
        </section>
      )}

      {codeFiles.length > 0 && (
        <div className="code-tabs" role="tablist" aria-label="Blueprint or app code">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'blueprint'}
            className={view === 'blueprint' ? 'is-active' : ''}
            onClick={() => setView('blueprint')}
          >
            Blueprint
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'app'}
            className={view === 'app' ? 'is-active' : ''}
            onClick={() => setView('app')}
          >
            App code · {codeFiles.length} file{codeFiles.length === 1 ? '' : 's'}
          </button>
        </div>
      )}

      {view === 'app' && codeFiles.length > 0 ? (
        <div className="app-code" data-testid="app-code-view">
          <div className="app-code-files" role="list" aria-label="Generated app files">
            {(() => {
              const groups = new Map<string, typeof codeFiles>();
              codeFiles.forEach((file) => {
                const slash = file.path.lastIndexOf('/');
                const dir = slash >= 0 ? file.path.slice(0, slash) : '.';
                groups.set(dir, [...(groups.get(dir) ?? []), file]);
              });
              return [...groups.entries()].map(([dir, files]) => (
                <div className="app-code-folder" key={dir}>
                  {dir !== '.' && (
                    <div className="app-code-folder-name" title={dir}>
                      {dir}/
                    </div>
                  )}
                  {files.map((file) => {
                    const name = dir === '.' ? file.path : file.path.slice(dir.length + 1);
                    return (
                      <button
                        type="button"
                        key={file.path}
                        role="listitem"
                        className={`app-code-file${file.path === activeFile?.path ? ' is-active' : ''}`}
                        onClick={() => setSelectedFile(file.path)}
                        title={file.path}
                      >
                        <span className="app-code-file-path">{name}</span>
                        <span className="app-code-file-size">{file.size} B</span>
                      </button>
                    );
                  })}
                </div>
              ));
            })()}
          </div>
          <div className="app-code-body">
            {codeManifest?.orphanFiles?.length ? (
              <div className="code-orphans" data-testid="code-orphans">
                Not mapped to any block:{' '}
                {codeManifest.orphanFiles.map((path) => (
                  <code key={path}>{path}</code>
                ))}
              </div>
            ) : null}
            <div className="app-code-head">
              <span className="code-filename">
                {showPseudocode ? 'Pseudocode · ' : ''}
                {activeFile?.path ?? 'file'}
              </span>
              {showPseudocode && pseudocodeEntry && (
                <span className="pseudocode-meta">
                  <span className="pseudocode-badge">{pseudocodeEntry.engine === 'ai' ? 'AI' : 'scripted'}</span>
                  {pseudocodeStale && (
                    <>
                      <span className="pseudocode-badge pseudocode-badge--stale" data-testid="pseudocode-stale">
                        Outdated — code changed
                      </span>
                      <button
                        type="button"
                        className="pseudocode-regenerate"
                        data-testid="pseudocode-regenerate"
                        onClick={() => void generatePseudocodeForActive()}
                        disabled={pseudocodeBusy}
                      >
                        {pseudocodeBusy ? 'Regenerating…' : 'Regenerate'}
                      </button>
                    </>
                  )}
                </span>
              )}
              <div className="app-code-head-actions">
                <button
                  type="button"
                  className={`copy-btn pseudocode-toggle${showPseudocode ? ' is-active' : ''}`}
                  data-testid="pseudocode-toggle"
                  onClick={togglePseudocode}
                  disabled={pseudocodeBusy}
                  aria-pressed={showPseudocode}
                  title={
                    pseudocodeEntry
                      ? showPseudocode
                        ? 'Back to code'
                        : pseudocodeStale
                          ? 'Show pseudocode (outdated — regenerate to refresh)'
                          : 'Show pseudocode'
                      : 'Generate pseudocode for this file'
                  }
                >
                  {pseudocodeBusy ? (
                    <span className="spinner spinner--small" aria-hidden="true" />
                  ) : (
                    <Icon name="sparkles" size={14} />
                  )}
                  {pseudocodeBusy ? 'Generating…' : pseudocodeEntry ? (showPseudocode ? 'Code' : 'Pseudocode') : 'Pseudocode'}
                </button>
                <button
                  type="button"
                  className="copy-btn"
                  onClick={handleCopy}
                  aria-label={showPseudocode ? 'Copy pseudocode' : 'Copy app code file'}
                >
                  <Icon name={copied ? 'check' : 'copy'} size={14} />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            {pseudocodeBusy && (
              <div className="pseudocode-loading" role="status" data-testid="pseudocode-loading">
                <span className="spinner spinner--small" aria-hidden="true" />
                <span>
                  Generating pseudocode for <code>{activeFile?.path ?? 'this file'}</code>… this can take a few seconds.
                </span>
              </div>
            )}
            {pseudocodeError && (
              <div className="pseudocode-error" role="alert" data-testid="pseudocode-error">
                {pseudocodeError}
              </div>
            )}
            {locationGroups.length > 0 && (() => {
              const visibleGroups = locationsExpanded ? locationGroups : locationGroups.slice(0, VISIBLE_LOCATION_CHIPS);
              const hiddenGroups = locationGroups.length - visibleGroups.length;
              return (
                <div className="app-code-locations" data-testid="app-code-locations">
                  <span className="app-code-locations-label">Block code</span>
                  {visibleGroups.map((group) => (
                    <button
                      type="button"
                      key={group.file}
                      className={`app-code-location${group.file === activeFile?.path ? ' is-active' : ''}`}
                      onClick={() => setSelectedFile(group.file)}
                      title={`${group.file} · ${group.ranges.join(', ')}`}
                    >
                      <code>{group.file}</code>
                      <span>{group.ranges.join(', ')}</span>
                    </button>
                  ))}
                  {locationGroups.length > VISIBLE_LOCATION_CHIPS && (
                    <button
                      type="button"
                      className="app-code-locations-toggle"
                      data-testid="app-code-locations-toggle"
                      aria-expanded={locationsExpanded}
                      onClick={() => setLocationsExpanded((open) => !open)}
                    >
                      {locationsExpanded ? 'Show fewer' : `+${hiddenGroups} more file${hiddenGroups === 1 ? '' : 's'}`}
                    </button>
                  )}
                </div>
              );
            })()}
            {showPseudocode && pseudocodeEntry ? (
              <div className="code-scroll app-code-scroll" data-testid="pseudocode-view">
                <pre className="code-pre app-code-pre pseudocode-pre" aria-label={`Pseudocode for ${activeFile?.path ?? ''}`}>
                  <code>
                    {pseudocodeEntry.text.split('\n').map((line, index) => (
                      <div className="app-code-line" key={index}>
                        <span className="line-num" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="line-text">{line || ' '}</span>
                      </div>
                    ))}
                  </code>
                </pre>
              </div>
            ) : (
              <div className="code-scroll app-code-scroll" ref={appScrollRef}>
                <pre className="code-pre app-code-pre" aria-label={`Generated app file ${activeFile?.path ?? ''}`}>
                  <code>
                    {(activeFile?.content ?? '// No content returned for this file.').split('\n').map((line, index) => {
                      const lineNumber = index + 1;
                      const inFocus = focusLocations.some(
                        (location) =>
                          location.file === activeFile?.path && lineNumber >= location.start && lineNumber <= location.end,
                      );
                      return (
                        <div className={`app-code-line${inFocus ? ' is-highlighted' : ''}`} key={lineNumber}>
                          <span className="line-num" aria-hidden="true">
                            {String(lineNumber).padStart(2, '0')}
                          </span>
                          <span className="line-text">{line || ' '}</span>
                        </div>
                      );
                    })}
                  </code>
                </pre>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="code-meta">
            <div className="code-file">
              <span className="file-dot" aria-hidden="true" />
              <span className="code-filename">Blueprint · taraskit.tsr</span>
              <span className="code-stat">
                {program.blocks.length} block{program.blocks.length === 1 ? '' : 's'} · {program.lines.length} lines
              </span>
              <span className={`code-git-status${uncommittedCount ? ' is-dirty' : ''}`}>
                <span className={`code-git-dot${uncommittedCount ? ' is-dirty' : ''}`} aria-hidden="true" />
                {uncommittedCount ? `${uncommittedCount} uncommitted` : 'committed'}
              </span>
            </div>
            <button type="button" className="copy-btn" onClick={handleCopy} aria-label="Copy blueprint">
              <Icon name={copied ? 'check' : 'copy'} size={14} />
              {copied ? 'Copied' : 'Copy blueprint'}
            </button>
          </div>
          <div className="code-target">
            <span>target</span>
            <code>{program.target}</code>
          </div>
          <div className="code-scroll" ref={scrollRef}>
            <pre className="code-pre" aria-label="Program blueprint">
              <code>
                {program.lines.map((line, index) => {
                  const highlighted = Boolean(line.blockId && line.blockId === selectedBlock);
                  const status = gitStatus[index];
                  return (
                    <div
                      key={`${index}-${line.text}`}
                      className={`code-row${line.blockId ? ' has-block' : ''}${highlighted ? ' is-highlighted' : ''} is-${status}`}
                      data-code-block={line.blockId}
                    >
                      <span className={`line-git ${status === 'committed' ? 'is-committed' : 'is-uncommitted'}`} aria-hidden="true" />
                      <span className="line-num" aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="line-text">{highlightLine(line.text)}</span>
                    </div>
                  );
                })}
              </code>
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
