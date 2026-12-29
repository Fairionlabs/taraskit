import { useEffect, useState, type FormEvent } from 'react';
import type { CodeStatus } from '../lib/code';
import type { AppTestRun } from '../lib/runner';
import type { BlockDef, SetupStatus, TestCase, TestKind, TestRunMode, TestSignal, TestTarget } from '../types';
import { BlockIcon, Icon } from './Icons';

interface TestDesignerProps {
  cases: TestCase[];
  blocks: BlockDef[];
  runMode: TestRunMode;
  running: boolean;
  statusMap: Record<string, TestSignal>;
  focusCaseId: string | null;
  onRunModeChange: (mode: TestRunMode) => void;
  onUpdateCase: (id: string, next: Partial<TestCase>) => void;
  onRemoveCase: (id: string) => void;
  onAddCase: (item: Omit<TestCase, 'id' | 'origin'>) => void;
  onRunTests: () => void;
  onClearFocus: () => void;
  testCode?: (id: string) => string;
  setupStatus?: SetupStatus;
  setupStep?: string;
  appTestRun?: AppTestRun | null;
  appTestsBusy?: boolean;
  onRunAppTests?: () => void;
  orchestratorOnline?: boolean;
  codeStatus?: CodeStatus;
}

const KINDS: { id: TestKind; label: string }[] = [
  { id: 'contract', label: 'Contract' },
  { id: 'validation', label: 'Validation' },
  { id: 'unit', label: 'Unit' },
  { id: 'integration', label: 'Integration' },
  { id: 'e2e', label: 'End-to-end' },
];

const RUN_MODES: { id: TestRunMode; label: string; hint: string }[] = [
  { id: 'demand', label: 'On demand', hint: 'You press “Run tests” in the stage.' },
  { id: 'deploy', label: 'Every deploy', hint: 'A deploy is any compile that changes the program revision.' },
  { id: 'both', label: 'Both', hint: 'Runs on every deploy, and whenever you ask.' },
];

interface Draft {
  label: string;
  target: TestTarget;
  kind: TestKind;
  expectation: string;
  enabled: boolean;
}

const EMPTY_DRAFT: Draft = {
  label: '',
  target: 'program',
  kind: 'unit',
  expectation: '',
  enabled: true,
};

function draftFromCase(test: TestCase): Draft {
  return {
    label: test.label,
    target: test.target,
    kind: test.kind,
    expectation: test.expectation,
    enabled: test.enabled,
  };
}

function targetLabel(target: TestTarget, blocks: BlockDef[]): string {
  if (target === 'program') return 'Whole program';
  return blocks.find((block) => block.id === target)?.name ?? target;
}

export function TestDesigner({
  cases,
  blocks,
  runMode,
  running,
  statusMap,
  focusCaseId,
  onRunModeChange,
  onUpdateCase,
  onRemoveCase,
  onAddCase,
  onRunTests,
  onClearFocus,
  testCode,
  setupStatus = 'ready',
  setupStep = '',
  appTestRun = null,
  appTestsBusy = false,
  onRunAppTests,
  orchestratorOnline = false,
  codeStatus = 'none',
}: TestDesignerProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  useEffect(() => {
    if (!focusCaseId) return;
    const match = cases.find((entry) => entry.id === focusCaseId);
    if (!match) {
      onClearFocus();
      return;
    }
    setEditingId(match.id);
    setDraft(draftFromCase(match));
    setEditorOpen(true);
    onClearFocus();
  }, [focusCaseId, cases, onClearFocus]);

  const openNew = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setEditorOpen(true);
  };

  const openEdit = (test: TestCase) => {
    setEditingId(test.id);
    setDraft(draftFromCase(test));
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = draft.label.trim();
    if (!label) return;
    if (editingId) {
      onUpdateCase(editingId, { ...draft, label });
    } else {
      onAddCase({ ...draft, label });
    }
    closeEditor();
  };

  const activeMode = RUN_MODES.find((mode) => mode.id === runMode) ?? RUN_MODES[0];
  const enabledCount = cases.filter((entry) => entry.enabled).length;
  const passCount = cases.filter((entry) => statusMap[entry.id] === 'pass').length;
  const failCount = cases.filter((entry) => statusMap[entry.id] === 'fail').length;
  const suiteSummary =
    cases.length === 0
      ? 'No tests yet'
      : failCount > 0
        ? `${passCount}/${passCount + failCount} passed · ${failCount} failed`
        : passCount === cases.length
          ? `${passCount}/${cases.length} passed`
          : 'Needs run';

  return (
    <div className="tests-tab" data-testid="tests">
      <div className="tests-head">
        <div>
          <h2>Test pipeline</h2>
        </div>
        <div className="tests-head-actions">
          <span className={`test-summary ${failCount ? 'is-fail' : passCount === cases.length && cases.length > 0 ? 'is-pass' : 'is-idle'}`}>
            {suiteSummary}
          </span>
          <button type="button" className="run-tests-btn" onClick={onRunTests} disabled={running || cases.length === 0}>
            <Icon name="play" size={13} />
            {running ? 'Running…' : 'Run now'}
          </button>
        </div>
      </div>

      <section className="pipeline-card" aria-label="Test pipeline">
        <div className="pipeline-head">
          <span className="pipeline-title">
            <Icon name="play" size={14} />
            Pipeline
          </span>
          <span className="pipeline-hint">{activeMode.hint}</span>
        </div>
        <div className="pipeline-modes" role="group" aria-label="When tests run">
          {RUN_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={runMode === mode.id ? 'is-active' : ''}
              aria-pressed={runMode === mode.id}
              onClick={() => onRunModeChange(mode.id)}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <div className="pipeline-meta">
          <span>{enabledCount} enabled</span>
          <span>{cases.length - enabledCount} disabled</span>
          <span>{cases.filter((entry) => entry.origin === 'custom').length} custom</span>
        </div>
      </section>

      <section className="app-tests-card" data-testid="app-tests" aria-label="Generated app tests">
        <div className="app-tests-head">
          <div>
            <span className="pipeline-title">
              <Icon name="code" size={14} />
              App tests
            </span>
            <span className="app-tests-hint">
              Runs the generated app’s own test files against the real Worker + local D1.
            </span>
          </div>
          <div className="app-tests-actions">
            {appTestRun && !appTestRun.error && (
              <span
                className={`test-summary ${
                  appTestRun.failed > 0 ? 'is-fail' : appTestRun.passed > 0 ? 'is-pass' : 'is-idle'
                }`}
              >
                {appTestRun.passed}/{appTestRun.passed + appTestRun.failed + appTestRun.skipped} passed
              </span>
            )}
            <button
              type="button"
              className="app-tests-run-btn"
              onClick={onRunAppTests}
              disabled={appTestsBusy || !orchestratorOnline || codeStatus === 'none' || codeStatus === 'generating'}
              data-testid="run-app-tests"
              title={
                !orchestratorOnline
                  ? 'Start the orchestrator to run the generated app tests'
                  : codeStatus === 'none'
                    ? 'Generate app code first (/code or taraskit code)'
                    : codeStatus === 'stale'
                      ? 'Code not aligned — run /code to update the app before running its tests'
                      : 'Run node --test on app/tests/*.test.mjs'
              }
            >
              <Icon name="play" size={13} />
              {appTestsBusy ? 'Running…' : 'Run app tests'}
            </button>
          </div>
        </div>
        {codeStatus === 'none' ? (
          <p className="app-tests-note">No generated app yet — run /code (or `taraskit code`) first.</p>
        ) : codeStatus === 'stale' ? (
          <p className="app-tests-note">Code not aligned — run /code before running the generated app tests.</p>
        ) : appTestsBusy ? (
          <p className="app-tests-note">
            <span className="spinner spinner--small" aria-hidden="true" /> Running app tests…
          </p>
        ) : appTestRun ? (
          <>
            {appTestRun.error && (
              <p className="app-tests-error" role="alert">
                {appTestRun.error}
              </p>
            )}
            {appTestRun.results.length > 0 && (
              <ul className="app-tests-list">
                {appTestRun.results.map((entry) => (
                  <li key={entry.id} className={`app-test-row is-${entry.status}`}>
                    <span className="app-test-dot" aria-hidden="true" />
                    <span className="app-test-label">{entry.label}</span>
                    {entry.detail && <span className="app-test-detail">{entry.detail}</span>}
                    <span className="app-test-meta">
                      {entry.status}
                      {entry.durationMs !== undefined ? ` · ${entry.durationMs} ms` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {appTestRun.output && (
              <details className="app-tests-output">
                <summary>Test output ({appTestRun.command || 'node --test'})</summary>
                <pre>{appTestRun.output}</pre>
              </details>
            )}
          </>
        ) : (
          <p className="app-tests-note">Not run yet — press “Run app tests” to execute the generated test files.</p>
        )}
      </section>

      <div className="tests-toolbar">
        <h3>Test cases</h3>
        <button type="button" className="tests-new-btn" onClick={openNew}>
          <Icon name="plus" size={14} />
          New test case
        </button>
      </div>

      {cases.length === 0 ? (
        <div className="tests-empty" data-testid="tests-empty">
          {setupStatus === 'working' ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <strong>Setting up tests from the brief…</strong>
              <span>{setupStep || 'The AI is writing project-specific tests for this app.'}</span>
            </>
          ) : setupStatus === 'none' ? (
            <>
              <strong>No tests yet</strong>
              <span>Commit the brief first — the AI will add project-specific tests for this app.</span>
            </>
          ) : setupStatus === 'error' ? (
            <>
              <strong>Setup failed</strong>
              <span>Retry the brief setup to generate this project’s tests.</span>
            </>
          ) : (
            <>
              <strong>No tests yet</strong>
              <span>The AI adds project-specific tests from the brief. You can also create your own test below.</span>
            </>
          )}
        </div>
      ) : (
      <ul className="tests-list">
        {cases.map((test) => {
          const status = statusMap[test.id] ?? 'stale';
          return (
          <li className={`test-case${test.enabled ? '' : ' is-disabled'}`} key={test.id} data-test-case={test.id}>
            <button
              type="button"
              className={`test-case-toggle test-case-toggle--${status}${test.enabled ? ' is-on' : ''}`}
              onClick={() => onUpdateCase(test.id, { enabled: !test.enabled })}
              aria-pressed={test.enabled}
              aria-label={`${test.enabled ? 'Disable' : 'Enable'} ${test.label}`}
              title={test.enabled ? 'Enabled — click to disable' : 'Disabled — click to enable'}
            >
              <span className="test-case-dot" aria-hidden="true" />
            </button>
            <div className="test-case-main">
              <span className="test-case-label">{test.label}</span>
              <span className="test-case-expectation" title={test.expectation}>
                {test.expectation || 'No expectation written yet.'}
              </span>
              <span className="test-case-meta">
                <span className="test-case-chip">{test.kind}</span>
                <span className="test-case-chip test-case-chip--target">
                  {test.target === 'program' ? (
                    'Whole program'
                  ) : (
                    <>
                      <BlockIcon blockKey={test.target} size={11} />
                      {targetLabel(test.target, blocks)}
                    </>
                  )}
                </span>
                <span className="test-case-origin">{test.origin === 'custom' ? 'custom' : 'AI'}</span>
              </span>
            </div>
            <div className="test-case-actions">
              <button type="button" onClick={() => openEdit(test)} aria-label={`Edit ${test.label}`}>
                <Icon name="sliders" size={13} />
              </button>
              <button type="button" onClick={() => onRemoveCase(test.id)} aria-label={`Remove ${test.label}`}>
                <Icon name="x" size={13} />
              </button>
            </div>
          </li>
          );
        })}
      </ul>
      )}

      {editorOpen && (
        <div className="test-modal" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit test case' : 'New test case'}>
          <div className="test-modal-card">
            <header className="test-modal-head">
              <div>
                <span className="eyebrow">{editingId ? 'Edit test case' : 'New test case'}</span>
                <h3>{editingId ? draft.label || 'Test case' : 'Design a new test'}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={closeEditor} aria-label="Close test editor">
                <Icon name="x" size={16} />
              </button>
            </header>

            <form className="test-modal-form" onSubmit={submit}>
              <label>
                <span>Name</span>
                <input
                  value={draft.label}
                  onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                  placeholder="e.g. Rejects a booking when the class is full"
                  maxLength={90}
                  required
                  autoFocus
                />
              </label>
              <div className="test-modal-row">
                <label>
                  <span>Target</span>
                  <select
                    value={draft.target}
                    onChange={(event) => setDraft({ ...draft, target: event.target.value as TestTarget })}
                  >
                    <option value="program">Whole program</option>
                    {blocks.map((block) => (
                      <option key={block.id} value={block.id}>
                        {block.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Type</span>
                  <select
                    value={draft.kind}
                    onChange={(event) => setDraft({ ...draft, kind: event.target.value as TestKind })}
                  >
                    {KINDS.map((kind) => (
                      <option key={kind.id} value={kind.id}>
                        {kind.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Expected behaviour</span>
                <textarea
                  value={draft.expectation}
                  onChange={(event) => setDraft({ ...draft, expectation: event.target.value })}
                  placeholder="Describe what must be true for this test to pass."
                  rows={3}
                  maxLength={240}
                />
              </label>
              <label className="test-modal-check">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
                />
                <span>Enabled in the pipeline</span>
              </label>
              {editingId && testCode && testCode(editingId).trim() && (
                <div className="test-code-section" data-testid="test-code">
                  <span className="test-code-label">Test code</span>
                  <pre className="test-code">
                    <code>{testCode(editingId)}</code>
                  </pre>
                </div>
              )}
              <div className="test-modal-actions">
                <button type="submit" disabled={!draft.label.trim()}>
                  <Icon name="check" size={14} />
                  {editingId ? 'Save test' : 'Create test'}
                </button>
                <button type="button" onClick={closeEditor}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
