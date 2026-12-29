import { useMemo, useState, type FormEvent } from 'react';
import { buildGraph, formatCommitTime, runGitCommand } from '../lib/history';
import type { CommitEntry } from '../types';

interface HistoryProps {
  commits: CommitEntry[];
  branch: string;
  onRestore: (id: string) => void;
  onCommit: (message: string) => void;
  onSetBranch: (name: string) => void;
}

const ROW_H = 40;
const LANE_W = 13;
const GRAPH_PAD = 14;

export function History({ commits, branch, onRestore, onCommit, onSetBranch }: HistoryProps) {
  const [message, setMessage] = useState('');
  const [command, setCommand] = useState('');
  const [output, setOutput] = useState<string[]>([]);

  const graph = useMemo(() => buildGraph(commits), [commits]);
  const graphWidth = GRAPH_PAD * 2 + graph.laneCount * LANE_W;

  const rowIndexById = useMemo(() => {
    const map = new Map<string, number>();
    graph.rows.forEach((row, index) => map.set(row.commit.id, index));
    return map;
  }, [graph]);

  const laneX = (lane: number) => GRAPH_PAD + lane * LANE_W + LANE_W / 2;
  const rowY = (index: number) => index * ROW_H + ROW_H / 2;

  const paths = useMemo(() => {
    const segments: { d: string; active: boolean }[] = [];
    graph.edges.forEach((edge) => {
      const fromIndex = rowIndexById.get(edge.from) ?? 0;
      const toIndex = rowIndexById.get(edge.to) ?? 0;
      const ax = laneX(edge.fromLane);
      const ay = rowY(fromIndex) + 5;
      const bx = laneX(edge.toLane);
      const by = rowY(toIndex) - 5;
      const d =
        edge.fromLane === edge.toLane
          ? `M ${ax} ${ay} L ${bx} ${by}`
          : `M ${ax} ${ay} L ${ax} ${(ay + by) / 2} L ${bx} ${(ay + by) / 2} L ${bx} ${by}`;
      segments.push({ d, active: edge.active });
    });
    return segments;
  }, [graph, rowIndexById]);

  const dots = useMemo(
    () =>
      graph.rows.map((row, index) => ({
        cx: laneX(row.lane),
        cy: rowY(index),
        r: row.isHead ? 5 : 4,
        head: row.isHead,
        active: row.onActivePath,
      })),
    [graph],
  );

  const submitCommit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onCommit(message.trim() || 'Manual checkpoint');
    setMessage('');
  };

  const submitCommand = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = command.trim();
    if (!text) return;
    const result = runGitCommand(text, { commits, branch });
    setOutput((previous) => [...previous, `$ ${text}`, ...result.lines].slice(-9));
    setCommand('');
    if (result.action?.type === 'commit') onCommit(result.action.message);
    if (result.action?.type === 'checkout') onRestore(result.action.id);
    if (result.action?.type === 'branch') onSetBranch(result.action.name);
  };

  return (
    <div className="history-tab" data-testid="history">
      <div className="history-head">
        <span className="history-branch-label">
          branch <strong>{branch}</strong>
        </span>
        <span className="history-count">{commits.length} commits</span>
      </div>

      <div className="history-inputs">
        <form className="history-cmd" onSubmit={submitCommand}>
          <span className="history-cmd-prefix" aria-hidden="true">
            $
          </span>
          <input
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder="git log — try commit, checkout <hash>, branch, status, help"
            aria-label="Git command"
            spellCheck={false}
            autoComplete="off"
          />
        </form>
        <form className="history-commit" onSubmit={submitCommit}>
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Checkpoint message (optional)"
            aria-label="Manual commit message"
            maxLength={120}
          />
          <button type="submit">Commit</button>
        </form>
      </div>

      {output.length > 0 && (
        <pre className="history-output" aria-label="Command output">
          {output.join('\n')}
        </pre>
      )}

      {commits.length === 0 ? (
        <p className="history-empty">No history yet — the first change writes the root commit.</p>
      ) : (
        <div className="history-tree" role="tree" aria-label="Commit tree">
          <svg
            className="history-lanes"
            width={graphWidth}
            height={commits.length * ROW_H}
            viewBox={`0 0 ${graphWidth} ${commits.length * ROW_H}`}
            aria-hidden="true"
          >
            {paths.map((segment, index) => (
              <path key={index} d={segment.d} className={segment.active ? 'is-active' : ''} />
            ))}
            {dots.map((dot, index) => (
              <circle
                key={index}
                cx={dot.cx}
                cy={dot.cy}
                r={dot.r}
                className={`${dot.head ? 'is-head' : ''} ${dot.active ? 'is-active' : ''}`}
              />
            ))}
          </svg>
          <ul className="history-rows">
            {graph.rows.map((row) => {
              const commit = row.commit;
              const head = row.isHead;
              return (
                <li
                  className={`history-row${head ? ' is-head' : ''}${row.onActivePath ? ' is-active' : ''}`}
                  key={commit.id}
                  style={{ paddingLeft: graphWidth }}
                  role="treeitem"
                  aria-current={head ? 'true' : undefined}
                >
                  <span className="history-row-main">
                    <span className="history-hash">{commit.id}</span>
                    {head && (
                      <span className="history-tag history-tag--head">HEAD → {branch}</span>
                    )}
                    {!head && row.isTip && commit.branch !== branch && (
                      <span className="history-tag history-tag--branch">{commit.branch}</span>
                    )}
                    {row.isRoot && <span className="history-tag history-tag--root">root</span>}
                    <span className="history-message">{commit.message}</span>
                    {commit.changes.length > 0 && (
                      <span className="history-changes">{commit.changes.join(' · ')}</span>
                    )}
                  </span>
                  <span className="history-time">{formatCommitTime(commit.time)}</span>
                  <button
                    type="button"
                    className={head ? ' is-current' : ''}
                    onClick={() => onRestore(commit.id)}
                    disabled={head}
                    title={head ? 'Current snapshot' : `Restore ${commit.id}`}
                  >
                    {head ? 'current' : 'restore'}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
