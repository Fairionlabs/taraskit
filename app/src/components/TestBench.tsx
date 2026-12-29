import type { StudioEvent, TestResult } from '../types';
import { Icon } from './Icons';

interface TestBenchProps {
  results: TestResult[];
  events: StudioEvent[];
  running: boolean;
  collapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  onRun: () => void;
}

function clock(ts: number): string {
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

function statusIcon(status: TestResult['status']) {
  if (status === 'pass') return <Icon name="check" size={12} strokeWidth={2.2} />;
  if (status === 'fail') return <Icon name="x" size={12} strokeWidth={2.2} />;
  if (status === 'skipped') return <Icon name="minus" size={12} strokeWidth={2.2} />;
  if (status === 'running') return <span className="spinner spinner--tiny" aria-hidden="true" />;
  return <span className="test-idle-dot" aria-hidden="true" />;
}

export function TestBench({ results, events, running, collapsed, onToggleCollapse, onRun }: TestBenchProps) {
  const total = results.length;
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  const finished = passed + failed + skipped;

  let summary = 'Not run yet';
  let tone: 'idle' | 'running' | 'pass' | 'fail' = 'idle';
  if (running) {
    summary = `Running ${finished}/${total}…`;
    tone = 'running';
  } else if (finished > 0) {
    if (failed > 0) {
      summary = `${passed}/${total - skipped} passed · ${failed} failed`;
      tone = 'fail';
    } else if (skipped > 0) {
      summary = `${passed}/${total - skipped} passed · ${skipped} skipped`;
      tone = passed > 0 ? 'pass' : 'idle';
    } else {
      summary = `${passed}/${total} passed`;
      tone = passed === total ? 'pass' : 'idle';
    }
  }

  return (
    <section className={`testbench${collapsed ? ' is-collapsed' : ''}`} aria-labelledby="testbench-title">
      <div
        className="testbench-head"
        onDoubleClick={() => onToggleCollapse(!collapsed)}
        title={collapsed ? 'Double-click to expand the test bench' : 'Double-click to collapse the test bench'}
      >
        <div className="testbench-title">
          <h3 id="testbench-title">Test bench</h3>
          <span className={`test-summary is-${tone}`} role="status" aria-live="polite">
            {summary}
          </span>
        </div>
        <div className="testbench-head-actions">
          <button type="button" className="run-tests-btn" onClick={onRun} disabled={running}>
          {running ? (
            <>
              <span className="spinner spinner--small" aria-hidden="true" />
              Running…
            </>
          ) : (
            <>
              <Icon name="play" size={13} />
              Run tests
            </>
          )}
          </button>
        </div>
      </div>

      {collapsed ? null : (
        <div className="testbench-body">
        <ul className="test-list" aria-label="Program tests">
          {results.map((result) => (
            <li
              key={result.id}
              className={`test-row is-${result.status}`}
              title={result.detail}
              aria-label={`${result.label}: ${result.status}. ${result.detail}`}
            >
              <span className="test-icon" aria-hidden="true">
                {statusIcon(result.status)}
              </span>
              <span className="test-label">{result.label}</span>
              <span className="test-meta">
                {result.status === 'pass' && result.duration !== undefined
                  ? `${result.duration} ms`
                  : result.status === 'fail'
                    ? 'failed'
                    : result.status === 'skipped'
                      ? 'skipped'
                      : ''}
              </span>
            </li>
          ))}
        </ul>

        <div className="event-log" aria-label="Runtime log">
          <div className="event-log-head">
            <span>Runtime</span>
            <span className="event-count">{events.length}</span>
          </div>
          {events.length === 0 ? (
            <p className="event-empty">Waiting for a submission.</p>
          ) : (
            <ul className="event-list">
              {events.slice(0, 6).map((event) => (
                <li key={event.id} className={`event-row event-${event.kind}`} title={event.text}>
                  <span className="event-time">{clock(event.time)}</span>
                  <span className="event-dot" aria-hidden="true" />
                  <span className="event-text">{event.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
      )}
    </section>
  );
}
