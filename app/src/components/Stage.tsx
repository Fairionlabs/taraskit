import { useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE } from '../data/config';
import type { DesignTheme, ImageCue } from '../lib/designs';
import type { CodeFile, CodeManifest, CodeStatus } from '../lib/code';
import type { PseudocodeEntry, PseudocodeMap } from '../lib/pseudocode';
import type { MisalignmentView } from '../lib/alignment';
import type { AppHealth, AppTestRun, DeployState, RunnerState } from '../lib/runner';
import { buildTests, initialResults, missingLabel, testCodeFor, type TestDef } from '../lib/tests';
import type {
  AppDoc,
  AppSpec,
  BlockKey,
  CommitEntry,
  CompiledProgram,
  ConfigItem,
  DesignHints,
  DesignId,
  ProjectModal,
  SetupStatus,
  SiteReference,
  Sliders,
  StudioTab,
  TestCase,
  TestResult,
  TestRunMode,
  TestSignal,
} from '../types';
import { CodeView } from './CodeView';
import { ConfigSection } from './ConfigSection';
import { Designs } from './Designs';
import { Docs } from './Docs';
import { History } from './History';
import { Icon, type IconName } from './Icons';
import { PreviewApp } from './PreviewApp';
import { ProjectBrief, type ProjectBriefProps } from './ProjectBrief';
import { ProjectPicker, type PickerProject } from './ProjectPicker';
import { Runbook } from './Runbook';
import { TestDesigner } from './TestDesigner';

interface StageProps {
  program: CompiledProgram;
  previousProgram: CompiledProgram | null;
  spec: AppSpec;
  sliders: Sliders;
  selectedOptionId: string | null;
  selectedBlock: BlockKey | null;
  tab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  projectModal: ProjectModal | null;
  onCloseProjectModal: () => void;
  onOpenBrief: () => void;
  onTestSignalChange: (status: { suite: TestSignal; map: Record<string, TestSignal> }) => void;
  onTestsRun?: (payload: {
    ranAt: number;
    passed: number;
    failed: number;
    results: { id: string; label: string; status: string; detail: string }[];
  }) => void;
  isGenerating: boolean;
  isTuning: boolean;
  setupStatus?: SetupStatus;
  setupStep?: string;
  onRetrySetup?: () => void;
  runner?: RunnerState;
  runnerBusy?: boolean;
  appHealth?: AppHealth | null;
  onAcceptCodeDrift?: () => void;
  codeDriftBusy?: boolean;
  deployState?: DeployState;
  deployBusy?: boolean;
  onDeploy?: () => void;
  onUndeploy?: () => void;
  previewMode?: 'blueprint' | 'live';
  onPreviewModeChange?: (mode: 'blueprint' | 'live') => void;
  onRunnerAction?: (action: 'start' | 'stop' | 'restart') => void;
  liveReloadKey?: number;
  onReloadLive?: () => void;
  orchestratorOnline?: boolean;
  appTestRun?: AppTestRun | null;
  appTestsBusy?: boolean;
  onRunAppTests?: () => void;
  misalignment?: MisalignmentView | null;
  onSelectBlock?: (blockId: BlockKey) => void;
  onFocusCodeBlock?: (blockId: BlockKey, view?: 'blueprint' | 'app') => void;
  design: DesignTheme;
  designs: DesignTheme[];
  designId: DesignId;
  hints: DesignHints;
  imageCues?: ImageCue[];
  siteReferences?: SiteReference[];
  codeStatus?: CodeStatus;
  codeManifest?: CodeManifest;
  codeFiles?: CodeFile[];
  pseudocode?: PseudocodeMap;
  onGeneratePseudocode?: (file: string, content: string) => Promise<PseudocodeEntry | null>;
  focusCodeBlock?: { blockId: string; at: number; view?: 'blueprint' | 'app' } | null;
  collapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  testCases: TestCase[];
  testRunMode: TestRunMode;
  docs: AppDoc[];
  focusTestCaseId: string | null;
  onTestRunModeChange: (mode: TestRunMode) => void;
  onUpdateTestCase: (id: string, next: Partial<TestCase>) => void;
  onRemoveTestCase: (id: string) => void;
  onAddTestCase: (item: Omit<TestCase, 'id' | 'origin'>) => void;
  onClearFocusTestCase: () => void;
  commits: CommitEntry[];
  commitBranch: string;
  onRestoreCommit: (id: string) => void;
  onManualCommit: (message: string) => void;
  onSetBranch: (name: string) => void;
  onCopied: () => void;
  onSelectDesign: (id: DesignId) => void;
  onHintsChange: (hints: DesignHints) => void;
  onRegenerateDesigns?: () => void;
  onOpenFullPage: (id: DesignId, device: 'desktop' | 'mobile') => void;
  onOpenPreviewFullPage?: (device: 'desktop' | 'mobile') => void;
  brief: ProjectBriefProps;
  projectList?: PickerProject[];
  onOpenProject?: (id: string) => void;
  onRemoveProject?: (id: string) => void;
  onOpenWorkspacePath?: (path: string) => Promise<string | null>;
  config: {
    items: ConfigItem[];
    onUpdate: (id: string, next: Partial<ConfigItem>) => void;
    onRemove: (id: string) => void;
    onAdd: (item: Omit<ConfigItem, 'id' | 'origin' | 'edited'>) => void;
  };
}

const TABS: { id: StudioTab; label: string; icon: IconName }[] = [
  { id: 'preview', label: 'Preview', icon: 'play' },
  { id: 'designs', label: 'Designs', icon: 'palette' },
];

const BLOCK_LABELS = Object.fromEntries(PALETTE.map((item) => [item.key, item.label])) as Record<BlockKey, string>;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'preview'
  );
}

export function Stage({
  program,
  previousProgram,
  spec,
  sliders,
  selectedOptionId,
  selectedBlock,
  tab,
  onTabChange,
  projectModal,
  onCloseProjectModal,
  onOpenBrief,
  onTestSignalChange,
  onTestsRun,
  isGenerating,
  isTuning,
  setupStatus = 'ready',
  setupStep = '',
  onRetrySetup,
  runner = { status: 'stopped', logs: [] },
  runnerBusy = false,
  appHealth = null,
  onAcceptCodeDrift,
  codeDriftBusy = false,
  deployState = { status: 'none' },
  deployBusy = false,
  onDeploy,
  onUndeploy,
  previewMode = 'blueprint',
  onPreviewModeChange,
  onRunnerAction,
  liveReloadKey = 0,
  onReloadLive,
  orchestratorOnline = false,
  appTestRun = null,
  appTestsBusy = false,
  onRunAppTests,
  misalignment = null,
  onSelectBlock,
  onFocusCodeBlock,
  design,
  designs,
  designId,
  hints,
  imageCues,
  siteReferences,
  codeStatus,
  codeManifest,
  codeFiles,
  pseudocode,
  onGeneratePseudocode,
  focusCodeBlock,
  collapsed,
  onToggleCollapse,
  testCases,
  testRunMode,
  docs,
  focusTestCaseId,
  onTestRunModeChange,
  onUpdateTestCase,
  onRemoveTestCase,
  onAddTestCase,
  onClearFocusTestCase,
  commits,
  commitBranch,
  onRestoreCommit,
  onManualCommit,
  onSetBranch,
  onCopied,
  onSelectDesign,
  onHintsChange,
  onRegenerateDesigns,
  onOpenFullPage,
  onOpenPreviewFullPage,
  brief,
  projectList,
  onOpenProject,
  onRemoveProject,
  onOpenWorkspacePath,
  config,
}: StageProps) {
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  );
  const [running, setRunning] = useState(false);
  const [lastRunRevision, setLastRunRevision] = useState<number | null>(null);
  const runToken = useRef(0);

  const present = useMemo(() => new Set(program.blocks.map((block) => block.id)), [program]);
  const tests = useMemo<TestDef[]>(() => {
    const enabledCases = new Set(testCases.filter((entry) => entry.enabled).map((entry) => entry.id));
    const auto = buildTests(spec, program).filter((test) => {
      const caseId =
        test.id.startsWith('model-')
          ? test.id
          : test.id === 'capacity' || test.id === 'reference'
            ? 'case-capacity'
            : `case-${test.id}`;
      return enabledCases.has(caseId);
    });
    const autoIds = new Set(auto.map((test) => test.id));
    const presentSet = new Set(program.blocks.map((block) => block.id));
    // AI-authored and custom test cases: verify the intent is present and its target exists.
    const authored: TestDef[] = testCases
      .filter((entry) => entry.enabled && !autoIds.has(entry.id) && entry.id !== 'case-capacity' && entry.id !== 'case-required' && entry.id !== 'case-contract' && entry.id !== 'case-total' && entry.id !== 'case-store' && entry.id !== 'case-output')
      .map((entry) => ({
        id: entry.id,
        label: entry.label,
        requires: entry.target === 'program' ? [] : [entry.target],
        run: () => {
          if (!entry.expectation.trim()) throw new Error('This test has no expectation written yet.');
          if (entry.target !== 'program' && !presentSet.has(entry.target)) {
            throw new Error(`Target block ${entry.target} is missing from the program.`);
          }
        },
      }));
    return [...auto, ...authored];
  }, [spec, program, testCases]);

  const [results, setResults] = useState<TestResult[]>(() => initialResults(tests));

  const statusMap = useMemo<Record<string, TestSignal>>(() => {
    const stale = lastRunRevision === null || lastRunRevision !== program.revision;
    const resultById = new Map(results.map((result) => [result.id, result.status]));
    const map: Record<string, TestSignal> = {};
    testCases.forEach((entry) => {
      const resultId =
        entry.origin === 'custom' || entry.id.startsWith('model-')
          ? entry.id
          : entry.id === 'case-capacity'
            ? (resultById.has('capacity') ? 'capacity' : 'reference')
            : entry.id.replace('case-', '');
      const status = resultById.get(resultId);
      map[entry.id] = stale || status === 'skipped' || status === undefined ? 'stale' : status === 'pass' ? 'pass' : 'fail';
    });
    return map;
  }, [lastRunRevision, program.revision, results, testCases]);

  // A new revision means new blocks, so old test results no longer apply.
  useEffect(() => {
    runToken.current += 1;
    setRunning(false);
    setResults(initialResults(tests));
  }, [program, tests]);

  const runTests = async () => {
    if (running) return;
    const token = (runToken.current += 1);
    setRunning(true);
    const presentSet = new Set(program.blocks.map((block) => block.id));
    let next: TestResult[] = tests.map((test) => ({
      id: test.id,
      label: test.label,
      status: 'idle',
      detail: '',
    }));
    setResults(next);
    let passed = 0;
    let failed = 0;
    let skipped = 0;

    for (let index = 0; index < tests.length; index += 1) {
      if (runToken.current !== token) return;
      const test = tests[index];
      const missing = missingLabel(test.requires, presentSet, BLOCK_LABELS);
      if (missing) {
        next = next.map((result, i) => (i === index ? { ...result, status: 'skipped', detail: missing } : result));
        setResults(next);
        skipped += 1;
        await wait(110);
        continue;
      }

      next = next.map((result, i) => (i === index ? { ...result, status: 'running', detail: 'Running…' } : result));
      setResults(next);
      await wait(190);
      if (runToken.current !== token) return;

      const started = performance.now();
      try {
        test.run();
        const ms = Math.max(1, Math.round(performance.now() - started));
        next = next.map((result, i) =>
          i === index ? { ...result, status: 'pass', detail: `Passed in ${ms} ms.`, duration: ms } : result,
        );
        passed += 1;
      } catch (error) {
        const ms = Math.max(1, Math.round(performance.now() - started));
        const message = error instanceof Error ? error.message : 'Assertion failed';
        next = next.map((result, i) =>
          i === index ? { ...result, status: 'fail', detail: message, duration: ms } : result,
        );
        failed += 1;
      }
      setResults(next);
      await wait(70);
    }

    if (runToken.current !== token) return;
    setRunning(false);
    setLastRunRevision(program.revision);
    onTestsRun?.({
      ranAt: Date.now(),
      passed,
      failed,
      results: next.map((result) => ({
        id: result.id,
        label: result.label,
        status: result.status,
        detail: result.detail,
      })),
    });
    void skipped;
  };

  // “Every deploy” pipeline: a deploy is any compile that bumps the program revision.
  useEffect(() => {
    if (testRunMode !== 'deploy' && testRunMode !== 'both') return undefined;
    const timer = window.setTimeout(() => {
      void runTests();
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program.revision, testRunMode]);

  // Report suite + per-case status up to the app shell (project menu, graph dots).
  useEffect(() => {
    const stale = lastRunRevision === null || lastRunRevision !== program.revision;
    const resultById = new Map(results.map((result) => [result.id, result.status]));
    const map: Record<string, TestSignal> = {};
    testCases.forEach((entry) => {
      const resultId =
        entry.origin === 'custom' || entry.id.startsWith('model-')
          ? entry.id
          : entry.id === 'case-capacity'
            ? (resultById.has('capacity') ? 'capacity' : 'reference')
            : entry.id.replace('case-', '');
      const status = stale ? undefined : resultById.get(resultId);
      map[entry.id] = status === 'pass' ? 'pass' : status === 'fail' ? 'fail' : 'stale';
    });
    const suite: TestSignal = stale
      ? 'stale'
      : results.some((result) => result.status === 'fail')
        ? 'fail'
        : results.length && results.every((result) => result.status === 'pass')
          ? 'pass'
          : 'stale';
    onTestSignalChange({ suite, map });
  }, [results, testCases, program.revision, lastRunRevision, onTestSignalChange]);

  const setupActive = setupStatus !== 'ready';
  const isDraft = selectedOptionId === null || setupStatus === 'none';
  const status =
    setupStatus === 'working'
      ? { tone: 'working', label: 'Setting up…' }
      : setupStatus === 'error'
        ? { tone: 'waiting', label: 'Setup failed' }
        : isGenerating
          ? { tone: 'working', label: 'Researching…' }
          : isTuning
            ? { tone: 'working', label: 'Retuning…' }
            : isDraft
              ? { tone: 'waiting', label: 'Draft' }
              : { tone: 'live', label: 'Live' };

  const slug = slugify(spec.title);

  // Project-menu windows are standalone overlays: they must open even when the
  // right-side stage is collapsed.
  const projectModalView = projectModal && (
    <div className="project-modal" role="dialog" aria-modal="true" aria-label="Project view">
      <div className="project-modal-card">
        <header className="project-modal-head">
          <h3>
            {projectModal === 'brief'
              ? 'Project Brief'
              : projectModal === 'config'
                ? 'Config'
                : projectModal === 'tests'
                  ? 'Tests'
                  : projectModal === 'docs'
                    ? 'Docs'
                    : projectModal === 'history'
                      ? 'History'
                      : projectModal === 'runbook'
                        ? 'Production plan'
                        : projectModal === 'projects'
                          ? 'Open project'
                          : 'Project editor'}
          </h3>
          <button type="button" className="icon-btn" onClick={onCloseProjectModal} aria-label="Close project view">
            <Icon name="x" size={16} />
          </button>
        </header>
        <div className="project-modal-body">
          {projectModal === 'brief' && <ProjectBrief {...brief} />}
          {projectModal === 'projects' && onOpenProject && (
            <ProjectPicker
              projects={projectList ?? []}
              onOpenProject={onOpenProject}
              onRemoveProject={onRemoveProject}
              onOpenPath={onOpenWorkspacePath}
            />
          )}
          {projectModal === 'config' && (
            <ConfigSection
              items={config.items}
              onUpdate={config.onUpdate}
              onRemove={config.onRemove}
              onAdd={config.onAdd}
            />
          )}
          {projectModal === 'tests' && (
            <TestDesigner
              cases={testCases}
              blocks={program.blocks}
              testCode={(id) => {
                const test = testCases.find((entry) => entry.id === id);
                return test ? testCodeFor(test, program) : '';
              }}
              runMode={testRunMode}
              running={running}
              statusMap={statusMap}
              focusCaseId={focusTestCaseId}
              onRunModeChange={onTestRunModeChange}
              onUpdateCase={onUpdateTestCase}
              onRemoveCase={onRemoveTestCase}
              onAddCase={onAddTestCase}
              onRunTests={() => void runTests()}
              onClearFocus={onClearFocusTestCase}
              setupStatus={setupStatus}
              setupStep={setupStep}
              appTestRun={appTestRun}
              appTestsBusy={appTestsBusy}
              onRunAppTests={onRunAppTests}
              orchestratorOnline={orchestratorOnline}
              codeStatus={codeStatus}
            />
          )}
          {projectModal === 'docs' && <Docs docs={docs} />}
          {projectModal === 'history' && (
            <History
              commits={commits}
              branch={commitBranch}
              onRestore={onRestoreCommit}
              onCommit={onManualCommit}
              onSetBranch={onSetBranch}
            />
          )}
          {projectModal === 'runbook' && <Runbook program={program} />}
          {projectModal === 'editor' && (
            <CodeView
              program={program}
              previousProgram={previousProgram}
              selectedBlock={selectedBlock}
              onCopied={onCopied}
              codeStatus={codeStatus}
              codeManifest={codeManifest}
              codeFiles={codeFiles}
              pseudocode={pseudocode}
              onGeneratePseudocode={onGeneratePseudocode}
              focusBlock={focusCodeBlock}
              misalignment={misalignment}
              drift={appHealth?.drift ?? null}
              onAcceptDrift={onAcceptCodeDrift}
              driftBusy={codeDriftBusy}
              onSelectBlock={onSelectBlock}
              onFocusBlock={onFocusCodeBlock}
            />
          )}
        </div>
      </div>
    </div>
  );

  if (collapsed) {
    return (
      <section className="stage stage--collapsed" aria-label="Live stage (collapsed)">
        <button
          type="button"
          className="stage-collapsed-expand"
          onClick={() => onToggleCollapse(false)}
          aria-label="Expand the live stage"
          title="Expand the live stage"
        >
          <Icon name="chevron-left" size={16} />
        </button>
        <span className="stage-collapsed-label">Live stage</span>
        <span className={`status-dot${status.tone === 'live' ? ' status-dot--live' : ''}`} aria-hidden="true" />
        {projectModalView}
      </section>
    );
  }

  const showRealApp =
    previewMode === 'live' || (previewMode === 'blueprint' && codeStatus === 'ready' && Boolean(orchestratorOnline));

  return (
    <section className="stage" aria-label="Live stage">
      <div
        className="stage-bar"
        onDoubleClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('button, select, input, .stage-tab')) return;
          onToggleCollapse(true);
        }}
        title="Double-click to collapse the live stage"
      >
        <div className="stage-tabs" role="tablist" aria-label="Stage views">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`stage-tab-${item.id}`}
                aria-selected={active}
                aria-controls={`stage-panel-${item.id}`}
                tabIndex={active ? 0 : -1}
                className={`stage-tab${active ? ' is-active' : ''}`}
                onClick={() => onTabChange(item.id)}
                data-tab={item.id}
              >
                <Icon name={item.icon} size={14} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="stage-bar-actions">
          <div className={`stage-status is-${status.tone}`} role="status" aria-live="polite">
            {status.tone === 'working' ? (
              <span className="spinner spinner--small" aria-hidden="true" />
            ) : (
              <span className={`status-dot${status.tone === 'live' ? ' status-dot--live' : ''}`} aria-hidden="true" />
            )}
            <span>{status.label}</span>
            {status.tone === 'live' && <span className="stage-rev">rev {program.revision}</span>}
          </div>
        </div>
      </div>

      <div
        className="stage-panel"
        role="tabpanel"
        id={`stage-panel-${tab}`}
        aria-labelledby={`stage-tab-${tab}`}
      >
        {tab === 'preview' && setupActive && (
          <div className="stage-setup" data-testid="stage-setup" data-setup-status={setupStatus}>
            <div className="stage-setup-frame" aria-hidden="true">
              <div className="setup-skeleton-browser">
                <span className="setup-skeleton-bar" />
                <span className="setup-skeleton-hero" />
                <div className="setup-skeleton-grid">
                  {[0, 1, 2].map((index) => (
                    <span className="setup-skeleton-card" key={index}>
                      <i />
                      <i />
                      <i />
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="stage-setup-message" role="status" aria-live="polite">
              {setupStatus === 'working' ? (
                <>
                  <span className="spinner spinner--large" aria-hidden="true" />
                  <strong>Setting up your UI and tests…</strong>
                  <span>{setupStep || 'The AI is reading the brief, drafting the interface and writing project-specific tests.'}</span>
                </>
              ) : setupStatus === 'error' ? (
                <>
                  <strong>Setup failed</strong>
                  <span>{setupStep || 'The AI did not finish setting up this project.'}</span>
                  <div className="setup-actions">
                    {onRetrySetup && (
                      <button type="button" className="setup-btn" onClick={onRetrySetup}>
                        Retry setup
                      </button>
                    )}
                    <button type="button" className="setup-btn setup-btn--ghost" onClick={onOpenBrief}>
                      Open Project Brief
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <strong>Your app will appear here</strong>
                  <span>Commit the brief — the AI will set up the UI, program graph and tests for this project.</span>
                  <button type="button" className="setup-btn" onClick={onOpenBrief}>
                    Open Project Brief
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'preview' && !setupActive && (
          <div className="preview-panel">
            {appHealth && (
              <div className="app-health" data-testid="app-health" aria-label="App health">
                <span className={`health-chip health-chip--${appHealth.aligned === 'aligned' ? 'ok' : appHealth.aligned === 'stale' ? 'warn' : appHealth.aligned === 'none' ? 'idle' : 'bad'}`} data-health="aligned" title="Blueprint vs generated app code">
                  <i aria-hidden="true" />
                  Aligned: {appHealth.aligned}
                </span>
                {appHealth.drift && appHealth.drift.files.length > 0 && (
                  <span
                    className="health-chip health-chip--warn"
                    data-health="drift"
                    title={`Code edited outside the blueprint: ${appHealth.drift.files.slice(0, 12).join(', ')}${appHealth.drift.files.length > 12 ? ' …' : ''}`}
                  >
                    <i aria-hidden="true" />
                    Code drift: {appHealth.drift.files.length}
                  </span>
                )}
                <span className={`health-chip health-chip--${appHealth.boot === 'running' ? 'ok' : appHealth.boot === 'starting' ? 'warn' : appHealth.boot === 'error' ? 'bad' : 'idle'}`} data-health="boot" title="Local generated-app runner">
                  <i aria-hidden="true" />
                  Boot: {appHealth.boot}
                </span>
                <span className={`health-chip health-chip--${appHealth.schema === 'ready' ? 'ok' : appHealth.schema === 'missing' ? 'bad' : appHealth.schema === 'error' ? 'bad' : 'idle'}`} data-health="schema" title="Database schema for the generated app">
                  <i aria-hidden="true" />
                  Schema: {appHealth.schema}
                </span>
                <span className={`health-chip health-chip--${appHealth.tests.status === 'pass' ? 'ok' : appHealth.tests.status === 'fail' ? 'bad' : 'idle'}`} data-health="tests" title="Generated app tests">
                  <i aria-hidden="true" />
                  Tests: {appHealth.tests.status === 'none' ? 'none' : `${appHealth.tests.status} ${appHealth.tests.passed}/${appHealth.tests.passed + appHealth.tests.failed}`}
                </span>
                <span className={`health-chip health-chip--${appHealth.orphans.count === 0 ? 'ok' : 'warn'}`} data-health="orphans" title={appHealth.orphans.files.join(', ') || 'No orphan files'}>
                  <i aria-hidden="true" />
                  Orphans: {appHealth.orphans.count}
                </span>
                <span className={`health-chip health-chip--${appHealth.git.state === 'clean' ? 'ok' : appHealth.git.state === 'dirty' ? 'warn' : 'idle'}`} data-health="git" title={appHealth.git.message || 'Workspace git'}>
                  <i aria-hidden="true" />
                  Git: {appHealth.git.state}
                </span>
              </div>
            )}
            <div className="preview-mode-bar" data-testid="preview-mode-bar">
              <div className="preview-mode-switch" role="group" aria-label="Preview mode">
                <button
                  type="button"
                  className={previewMode === 'blueprint' ? 'is-active' : ''}
                  aria-pressed={previewMode === 'blueprint'}
                  onClick={() => onPreviewModeChange?.('blueprint')}
                  data-testid="preview-mode-blueprint"
                >
                  Blueprint preview
                </button>
                <button
                  type="button"
                  className={previewMode === 'live' ? 'is-active' : ''}
                  aria-pressed={previewMode === 'live'}
                  onClick={() => onPreviewModeChange?.('live')}
                  data-testid="preview-mode-live"
                >
                  Live app
                </button>
              </div>
              {showRealApp && (
                <div className="runner-controls" data-testid="runner-controls">
                  <span className={`runner-status runner-status--${runner.status}`} data-testid="runner-status">
                    <span className="status-dot" aria-hidden="true" />
                    {runner.status === 'running'
                      ? `Running${runner.port ? ` · :${runner.port}` : ''}`
                      : runner.status === 'starting'
                        ? 'Starting…'
                        : runner.status === 'error'
                          ? 'Error'
                          : 'Stopped'}
                  </span>
                  {runner.status === 'running' ? (
                    <>
                      <button type="button" onClick={() => onRunnerAction?.('restart')} disabled={runnerBusy}>
                        Restart
                      </button>
                      <button type="button" onClick={() => onRunnerAction?.('stop')} disabled={runnerBusy}>
                        Stop
                      </button>
                      {runner.url && (
                        <a className="runner-link" href={runner.url} target="_blank" rel="noreferrer">
                          Open ↗
                        </a>
                      )}
                    </>
                  ) : runner.status === 'starting' ? (
                    <button type="button" onClick={() => onRunnerAction?.('stop')} disabled={runnerBusy}>
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="runner-start"
                      onClick={() => onRunnerAction?.('start')}
                      disabled={runnerBusy || codeStatus !== 'ready' || !orchestratorOnline}
                    >
                      <Icon name="play" size={12} />
                      Start app
                    </button>
                  )}
                  {runner.status === 'running' && onReloadLive && (
                    <button type="button" onClick={onReloadLive} title="Reload the live app iframe">
                      Reload
                    </button>
                  )}
                </div>
              )}
              {showRealApp && orchestratorOnline && codeStatus === 'ready' && (
                <div className="deploy-controls" data-testid="deploy-controls">
                  {deployState.status === 'ready' && deployState.url ? (
                    <>
                      <a className="runner-link deploy-link" href={deployState.url} target="_blank" rel="noreferrer" title={deployState.workerName}>
                        Share link ↗
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(deployState.url ?? '');
                        }}
                      >
                        Copy
                      </button>
                      <button type="button" onClick={onUndeploy} disabled={deployBusy}>
                        Remove
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="runner-start"
                      onClick={onDeploy}
                      disabled={deployBusy || deployState.status === 'deploying'}
                      title="Deploy the generated app to Cloudflare Workers and get a public share link"
                    >
                      {deployState.status === 'deploying' || deployBusy ? 'Deploying…' : 'Share'}
                    </button>
                  )}
                  {deployState.status === 'error' && (
                    <span className="deploy-error" role="alert" title={deployState.error}>
                      {deployState.error}
                    </span>
                  )}
                </div>
              )}
            </div>
            {showRealApp ? (
              <div className="live-app-panel" data-testid="live-app-panel" data-runner-status={runner.status}>
                {previewMode === 'blueprint' && (
                  <div className="preview-real-note" data-testid="preview-real-note">
                    Blueprint preview — showing the aligned real app. It matches Live app 1:1; switch to Live app for the same controls and logs.
                  </div>
                )}
                {codeStatus !== 'ready' ? (
                  <div className="live-app-message">
                    <Icon name="code" size={22} />
                    <strong>{codeStatus === 'stale' ? 'Code not aligned' : 'No generated app yet'}</strong>
                    <span>
                      {codeStatus === 'stale'
                        ? 'The blueprint changed since the last scaffold. Run /code in AI Co-op (or `taraskit code`) before running the live app.'
                        : 'Run /code in AI Co-op (or `taraskit code`) to scaffold the app before running it.'}
                    </span>
                  </div>
                ) : !orchestratorOnline ? (
                  <div className="live-app-message">
                    <Icon name="play" size={22} />
                    <strong>Orchestrator offline</strong>
                    <span>Start the local orchestrator to run the generated app: `cd orchestrator && npm run dev`.</span>
                  </div>
                ) : runner.status === 'running' && runner.url ? (
                  <div className={`browser-frame live-browser${mobile ? ' is-mobile' : ''}`}>
                    <div className="browser-bar">
                      <div className="browser-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </div>
                      <div className="browser-url" title={runner.url}>
                        <Icon name="lock" size={10} />
                        <span>{runner.url.replace(/^https?:\/\//, '')}</span>
                      </div>
                      <div className="browser-tools">
                        <div className="device-toggle" role="group" aria-label="Live preview size">
                          <button
                            type="button"
                            className={!mobile ? 'is-active' : ''}
                            aria-pressed={!mobile}
                            aria-label="Desktop live preview"
                            onClick={() => setMobile(false)}
                          >
                            <Icon name="desktop" size={14} />
                          </button>
                          <button
                            type="button"
                            className={mobile ? 'is-active' : ''}
                            aria-pressed={mobile}
                            aria-label="Mobile live preview"
                            onClick={() => setMobile(true)}
                          >
                            <Icon name="phone" size={14} />
                          </button>
                        </div>
                        <a className="browser-expand" href={runner.url} target="_blank" rel="noreferrer" title="Open the live app in a new tab">
                          <Icon name="arrow-up-right" size={13} />
                        </a>
                      </div>
                    </div>
                    <div className="browser-body browser-body--live">
                      <iframe
                        key={`${runner.url}-${liveReloadKey}`}
                        src={runner.url}
                        title="Live generated app"
                        data-testid="live-app-frame"
                      />
                    </div>
                  </div>
                ) : runner.status === 'starting' ? (
                  <div className="live-app-message">
                    <span className="spinner spinner--large" aria-hidden="true" />
                    <strong>Starting your app…</strong>
                    <span>Booting the generated Worker, local D1 and frontend.</span>
                  </div>
                ) : runner.status === 'error' ? (
                  <div className="live-app-message is-error">
                    <Icon name="x" size={22} />
                    <strong>App failed to start</strong>
                    <span>{runner.error || 'Check the runner logs below.'}</span>
                    <button type="button" className="setup-btn" onClick={() => onRunnerAction?.('start')} disabled={runnerBusy}>
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="live-app-message">
                    <Icon name="play" size={22} />
                    <strong>App is stopped</strong>
                    <span>Start the generated app to run the real frontend, Worker API and local D1.</span>
                    <button type="button" className="setup-btn" onClick={() => onRunnerAction?.('start')} disabled={runnerBusy}>
                      <Icon name="play" size={12} />
                      Start app
                    </button>
                  </div>
                )}
                <details className="runner-logs" data-testid="runner-logs" open={runner.status === 'error' || runner.status === 'stopped'}>
                  <summary>
                    Runner logs <span>{runner.logs.length}</span>
                  </summary>
                  <pre>
                    {runner.logs.length
                      ? runner.logs
                          .slice(-120)
                          .map((line) => {
                            const time = new Date(line.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                            const prefix = line.stream === 'stderr' ? 'ERR ' : line.stream === 'system' ? '• ' : '';
                            return `[${time}] ${prefix}${line.text}`;
                          })
                          .join('\n')
                      : 'No runner logs yet.'}
                  </pre>
                </details>
              </div>
            ) : (
              <>
            {isDraft && !isGenerating && (
              <div className="stale-banner">
                <Icon name="compass" size={15} />
                <span>You’re viewing the previous program.</span>
                <button type="button" onClick={onOpenBrief}>
                  Open Project Brief
                </button>
              </div>
            )}
            <div className={`browser-frame${mobile ? ' is-mobile' : ''}`}>
              <div className="browser-bar">
                <div className="browser-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="browser-url" title={`${slug}.taraskit.app`}>
                  <Icon name="lock" size={10} />
                  <span>{slug}.taraskit.app</span>
                </div>
                <div className="browser-tools">
                  <div className="device-toggle" role="group" aria-label="Preview size">
                    <button
                      type="button"
                      className={!mobile ? 'is-active' : ''}
                      aria-pressed={!mobile}
                      aria-label="Desktop preview"
                      title="Desktop preview"
                      onClick={() => setMobile(false)}
                    >
                      <Icon name="desktop" size={14} />
                    </button>
                    <button
                      type="button"
                      className={mobile ? 'is-active' : ''}
                      aria-pressed={mobile}
                      aria-label="Mobile preview"
                      title="Mobile preview"
                      onClick={() => setMobile(true)}
                    >
                      <Icon name="phone" size={14} />
                    </button>
                  </div>
                  {onOpenPreviewFullPage && (
                    <button
                      type="button"
                      className="browser-expand"
                      onClick={() => onOpenPreviewFullPage(mobile ? 'mobile' : 'desktop')}
                      aria-label="Open this design as a full-page preview"
                      title="Open full-page preview"
                    >
                      <Icon name="expand" size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className={`preview-code-note preview-code-note--${codeStatus ?? 'none'}`} data-testid="preview-code-note">
                <Icon name="info" size={13} />
                <span>
                  {codeStatus === 'ready'
                    ? 'Blueprint preview — app code is ready. Switch to Live app to run the generated app, or open View code in the header.'
                    : codeStatus === 'generating'
                      ? 'Blueprint preview — app code is being scaffolded.'
                      : codeStatus === 'stale'
                        ? 'Blueprint preview — code not aligned. Run /code in AI Co-op to scaffold the latest blueprint.'
                        : 'Blueprint preview — code not generated. Run /code in AI Co-op to scaffold the whole app.'}
                </span>
              </div>
              <div className="browser-body">
                <PreviewApp
                  key={`${program.revision}-${spec.title}`}
                  spec={spec}
                  design={design}
                  sliders={sliders}
                  present={present}
                  onEvent={() => undefined}
                  mobile={mobile}
                  model={program.model}
                />
              </div>
            </div>
              </>
            )}
          </div>
        )}

        {tab === 'designs' && setupActive && (
          <div className="stage-setup" data-testid="stage-setup" data-setup-status={setupStatus}>
            <div className="stage-setup-frame" aria-hidden="true">
              <div className="setup-skeleton-browser">
                <span className="setup-skeleton-bar" />
                <div className="setup-skeleton-grid">
                  {[0, 1, 2, 3].map((index) => (
                    <span className="setup-skeleton-card" key={index}>
                      <i />
                      <i />
                      <i />
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="stage-setup-message" role="status" aria-live="polite">
              {setupStatus === 'working' ? (
                <>
                  <span className="spinner spinner--large" aria-hidden="true" />
                  <strong>Setting up design directions…</strong>
                  <span>{setupStep || 'The AI is drafting distinct design directions for this project.'}</span>
                </>
              ) : (
                <>
                  <strong>No designs yet</strong>
                  <span>Commit the brief — the AI will create project-specific design directions.</span>
                  <button type="button" className="setup-btn" onClick={onOpenBrief}>
                    Open Project Brief
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'designs' && !setupActive && (
          <Designs
            spec={spec}
            designs={designs}
            designId={designId}
            hints={hints}
            sliders={sliders}
            present={present}
            imageCues={imageCues}
            siteReferences={siteReferences}
            onSelectDesign={onSelectDesign}
            onHintsChange={onHintsChange}
            onRegenerateDesigns={onRegenerateDesigns}
            onOpenFullPage={onOpenFullPage}
            liveAppUrl={codeStatus === 'ready' && runner.status === 'running' ? runner.url ?? null : null}
            liveAppKey={liveReloadKey}
          />
        )}
      </div>

      {projectModalView}
    </section>
  );
}
