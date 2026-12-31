import { useState, type DragEvent, type MouseEvent } from 'react';
import { LANES, PALETTE_BY_KEY, kindLabel, laneForKind } from '../data/config';
import type { AppSpec, BlockDef, BlockKey, CompiledProgram, OptionalMap, SetupStatus, Sliders, TestCase, TestSignal } from '../types';
import { hasSystemView } from '../lib/system';
import { BlockIcon, Icon } from './Icons';
import { Inspector } from './Inspector';
import { SystemGraph } from './SystemGraph';

export interface ProgramCanvasProps {
  program: CompiledProgram;
  spec: AppSpec;
  sliders: Sliders;
  optional: OptionalMap;
  present: Set<BlockKey>;
  selectedBlock: BlockKey | null;
  isGenerating: boolean;
  isStale: boolean;
  isFullscreen?: boolean;
  collapsed: boolean;
  focusActive: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  onToggleFocus: () => void;
  tests: TestCase[];
  testStatusMap: Record<string, TestSignal>;
  onOpenTest: (test: TestCase) => void;
  onSelect: (key: BlockKey | null) => void;
  onAdd: (key: BlockKey) => void;
  onRemove: (key: BlockKey) => void;
  onUpdateBlockRuntime?: (id: BlockKey, patch: { runtime?: string; hosting?: string }) => void;
  onOpenCode: (blockId?: BlockKey) => void;
  onOpenBlueprint?: (blockId?: BlockKey) => void;
  onOpenBrief: () => void;
  onToggleFullscreen?: () => void;
  codeStatus?: import('../lib/code').CodeStatus;
  codeBlockMap?: Record<string, import('../lib/code').CodeBlockLocation[]>;
  setupStatus?: SetupStatus;
  setupStep?: string;
  onRetrySetup?: () => void;
}

function laneFor(block: BlockDef): BlockDef['lane'] {
  return block.lane ?? laneForKind(block.kind);
}

function kindTag(block: BlockDef): string {
  return block.kind === 'interface' ? `Interface · ${block.audience ?? 'external'}` : kindLabel(block.kind);
}

function clock(ts: number): string {
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

export function ProgramCanvas({
  program,
  spec,
  sliders,
  optional,
  present,
  selectedBlock,
  isGenerating,
  isStale,
  isFullscreen = false,
  collapsed,
  focusActive,
  onToggleCollapse,
  onToggleFocus,
  tests,
  testStatusMap,
  onOpenTest,
  onSelect,
  onAdd,
  onRemove,
  onUpdateBlockRuntime,
  onOpenCode,
  onOpenBlueprint,
  onOpenBrief,
  onToggleFullscreen,
  codeStatus,
  codeBlockMap,
  setupStatus = 'ready',
  setupStep = '',
  onRetrySetup,
}: ProgramCanvasProps) {
  const [dragOver, setDragOver] = useState(false);
  const selected = selectedBlock ? program.blocks.find((block) => block.id === selectedBlock) : undefined;
  const systemMode = hasSystemView(program);
  const lanes = LANES.map((lane) => ({ ...lane, blocks: program.blocks.filter((block) => laneFor(block) === lane.id) })).filter(
    (lane) => lane.blocks.length > 0,
  );

  const setupActive = setupStatus !== 'ready';

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (setupActive || isGenerating || isStale) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next)) setDragOver(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (setupActive || isGenerating || isStale) return;
    const raw = event.dataTransfer.getData('application/x-taraskit-block') || event.dataTransfer.getData('text/plain');
    if (raw && raw in PALETTE_BY_KEY) onAdd(raw as BlockKey);
  };

  const handleBackgroundClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('.block-card') || target.closest('.inspector') || target.closest('.canvas-veil')) return;
    onSelect(null);
  };

  return (
    <div
      className={`canvas-wrap${dragOver ? ' is-dragover' : ''}${selected ? ' has-inspector' : ''}${isFullscreen ? ' is-fullscreen' : ''}${collapsed ? ' is-collapsed' : ''}`}
      onClick={handleBackgroundClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="program-canvas"
    >
      <div
        className="canvas-head"
        onDoubleClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('button')) return;
          onToggleCollapse(!collapsed);
        }}
        title={collapsed ? 'Double-click to expand the program graph' : 'Double-click to collapse the program graph'}
      >
        <div className="panel-heading">
          <span className="step-index">02</span>
          <h2>Program graph</h2>
        </div>
        <div className="canvas-head-actions">
          <span className="canvas-meta">
            {setupActive
              ? setupStatus === 'working'
                ? 'setting up…'
                : setupStatus === 'error'
                  ? 'setup failed'
                  : 'waiting for brief'
              : `${program.blocks.length} block${program.blocks.length === 1 ? '' : 's'} · compiled ${clock(program.compiledAt)}`}
          </span>
          {!setupActive && !isFullscreen && (
            <>
              <button
                type="button"
                className="canvas-fs-btn canvas-focus-btn"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleFocus();
                }}
                title={focusActive ? 'Show every section again' : 'Collapse everything except the graph'}
                aria-label={focusActive ? 'Show every section again' : 'Focus on the program graph'}
              >
                <Icon name="target" size={13} />
                <span>{focusActive ? 'Show all' : 'Focus'}</span>
              </button>
            </>
          )}
          {!setupActive && !isFullscreen && onToggleFullscreen && (
            <button
              type="button"
              className="canvas-fs-btn"
              onClick={(event) => {
                event.stopPropagation();
                onToggleFullscreen();
              }}
              title="View the program graph in full screen"
              aria-label="View program graph in full screen"
            >
              <Icon name="expand" size={13} />
              <span>Full screen</span>
            </button>
          )}
        </div>
      </div>

      {collapsed ? (
        <div
          className="canvas-collapsed"
          onDoubleClick={() => onToggleCollapse(false)}
          title="Double-click to expand the program graph"
        >
          <span className="canvas-collapsed-mark" aria-hidden="true">
            <Icon name="layers" size={22} />
          </span>
          <strong>Program graph collapsed</strong>
          <span>Expand it to drag and inspect blocks, or open it full screen.</span>
          <div className="canvas-collapsed-actions">
            <button
              type="button"
              className="veil-btn"
              onClick={(event) => {
                event.stopPropagation();
                onToggleCollapse(false);
              }}
            >
              Expand graph
              <Icon name="chevron-down" size={14} />
            </button>
            {onToggleFullscreen && (
              <button
                type="button"
                className="veil-btn veil-btn--ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleFullscreen();
                }}
              >
                Full screen
                <Icon name="expand" size={14} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={`canvas-scroll${systemMode ? ' is-system' : ''}`}>
        {setupActive ? (
          <div className="canvas-setup" data-testid="setup-state" data-setup-status={setupStatus}>
            <div className="setup-skeleton" aria-hidden="true">
              {[0, 1, 2].map((lane) => (
                <div className="setup-skeleton-lane" key={lane}>
                  <span className="setup-skeleton-title" />
                  {[0, 1, 2].map((card) => (
                    <span className={`setup-skeleton-card${lane === 1 && card === 0 ? ' is-accent' : ''}`} key={card}>
                      <i />
                      <i />
                      <i />
                    </span>
                  ))}
                </div>
              ))}
            </div>
            <div className="setup-message" role="status" aria-live="polite">
              {setupStatus === 'working' ? (
                <>
                  <span className="spinner spinner--large" aria-hidden="true" />
                  <strong>Setting up your program graph, UI and tests…</strong>
                  <span>{setupStep || 'Reading the brief and building this project from scratch.'}</span>
                  <span className="setup-note">The AI is analyzing the brief, drafting the app and deriving the blocks. Nothing is shown until it is ready.</span>
                </>
              ) : setupStatus === 'error' ? (
                <>
                  <span className="veil-icon" aria-hidden="true">
                    <Icon name="x" size={24} />
                  </span>
                  <strong>Setup failed</strong>
                  <span>{setupStep || 'The AI did not finish setting up this project.'}</span>
                  <div className="setup-actions">
                    {onRetrySetup && (
                      <button type="button" className="veil-btn" onClick={onRetrySetup}>
                        Retry setup
                        <Icon name="reset" size={14} />
                      </button>
                    )}
                    <button type="button" className="veil-btn veil-btn--ghost" onClick={onOpenBrief}>
                      Open Project Brief
                      <Icon name="arrow-right" size={15} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="veil-icon" aria-hidden="true">
                    <Icon name="compass" size={24} />
                  </span>
                  <strong>Start with the brief</strong>
                  <span>Describe what you want to build — the AI will set up the program graph, UI and tests for this project.</span>
                  <button type="button" className="veil-btn" onClick={onOpenBrief}>
                    Open Project Brief
                    <Icon name="arrow-right" size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
        {systemMode && (
          <SystemGraph program={program} selectedBlock={selectedBlock} onSelect={onSelect} />
        )}

        {!systemMode && lanes.length === 0 && (
          <div className="canvas-empty">
            <span className="canvas-empty-mark" aria-hidden="true">
              <Icon name="layers" size={24} />
            </span>
            <strong>No blocks in this program.</strong>
            <span>Drag a block from the shelf here and the AI will generate it on the fly.</span>
          </div>
        )}

        {!systemMode && lanes.map((lane) => (
          <div className="lane" key={lane.id} data-lane={lane.id}>
            <div className="lane-head">
              <span className="lane-title">{lane.title}</span>
              <span className="lane-rule" aria-hidden="true" />
              <span className="lane-count">{lane.blocks.length}</span>
            </div>
            <div className="lane-cards">
              {lane.blocks.map((block, index) => {
                const isSelected = selectedBlock === block.id;
                return (
                  <article
                    key={`${program.revision}-${block.id}`}
                    className={`block-card cat-${block.id}${isSelected ? ' is-selected' : ''}`}
                    style={{ ['--i' as string]: index }}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`Inspect ${block.name} block`}
                    data-block={block.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(isSelected ? null : block.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      event.stopPropagation();
                      onSelect(isSelected ? null : block.id);
                    }}
                  >
                    <span className="block-card-top">
                      <span className="block-cat">
                        <span className={`cat-dot cat-${block.id}`} aria-hidden="true" />
                        <BlockIcon blockKey={block.id} size={13} />
                        {kindTag(block)}
                      </span>
                      <span className="block-origin">
                        {block.custom ? 'custom' : block.kind === 'modifier' ? (block.auto ? 'auto' : 'modifier') : 'core'}
                      </span>
                    </span>
                    <span className="block-sig">{block.signature}</span>
                    <span className="block-name">{block.name}</span>
                    <span className="block-ports" aria-label="Ports">
                      {block.ports.map((port) => (
                        <span className={`port-chip port-chip--${port.direction}`} key={`${port.direction}-${port.name}`}>
                          {port.direction === 'in' ? '↓' : '↑'} {port.name}
                        </span>
                      ))}
                    </span>
                    <span className="block-role" title={block.role}>
                      {block.role}
                    </span>
                    <span className="block-tags">
                      {block.tags.slice(0, 3).map((tag) => (
                        <span className="block-tag" key={tag}>
                          {tag}
                        </span>
                      ))}
                      <span className="block-inspect" aria-hidden="true">
                        <Icon name="arrow-up-right" size={12} />
                      </span>
                    </span>
                  </article>
                );
              })}
            </div>
          </div>
        ))}

        {!systemMode && tests.filter((test) => test.enabled).length > 0 && (
          <div className="lane lane--tests" data-lane="tests">
            <div className="lane-head">
              <span className="lane-title">Tests</span>
              <span className="lane-rule" aria-hidden="true" />
              <span className="lane-count">{tests.filter((test) => test.enabled).length}</span>
            </div>
            <div className="test-nodes">
              {tests
                .filter((test) => test.enabled)
                .map((test, index) => {
                  const status = testStatusMap[test.id] ?? 'stale';
                  return (
                    <button
                      key={test.id}
                      type="button"
                      className={`test-node test-node--${status}${test.origin === 'custom' ? ' is-custom' : ''}`}
                      style={{ ['--i' as string]: index }}
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenTest(test);
                      }}
                      title={`${test.label} — ${test.expectation}`}
                      aria-label={`Open test case: ${test.label}`}
                      data-test-node={test.id}
                    >
                      <span className="test-node-dot" aria-hidden="true" />
                      <span className="test-node-label">{test.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

          </>
        )}

        <div className="drop-hint" aria-hidden="true">
          <Icon name="plus" size={13} />
          Drop a block anywhere to generate it for this brief
        </div>
        </div>
      )}

      {!setupActive && isGenerating && (
        <div className="canvas-veil canvas-veil--working" role="status" aria-live="polite">
          <span className="scanline" aria-hidden="true" />
          <span className="spinner spinner--large" aria-hidden="true" />
          <strong>Researching directions…</strong>
          <span>Reading the brief, problem and audience — drafting clickable options.</span>
        </div>
      )}

      {!setupActive && !isGenerating && isStale && (
        <div className="canvas-veil canvas-veil--stale">
          <span className="veil-icon" aria-hidden="true">
            <Icon name="compass" size={24} />
          </span>
          <strong>Brief not committed yet</strong>
          <span>Open the Project Brief and commit it to build the first version.</span>
          <button type="button" className="veil-btn" onClick={onOpenBrief}>
            Open Project Brief
            <Icon name="arrow-right" size={15} />
          </button>
        </div>
      )}

      {!setupActive && selected && (
        <Inspector
          spec={spec}
          block={selected}
          sliders={sliders}
          optional={optional}
          present={present}
          onClose={() => onSelect(null)}
          onOpenCode={() => onOpenCode(selected.id)}
          onOpenBlueprint={onOpenBlueprint ? () => onOpenBlueprint(selected.id) : undefined}
          onRemove={onRemove}
          onUpdateRuntime={onUpdateBlockRuntime ? (patch) => onUpdateBlockRuntime(selected.id, patch) : undefined}
          connections={program.connections}
          childCount={program.blocks.filter((entry) => entry.parent === selected.id).length}
          codeStatus={codeStatus}
          codeLocations={codeBlockMap?.[selected.id] ?? []}
        />
      )}
    </div>
  );
}
