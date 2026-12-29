/** Local generated-app runner state + client (shared by the studio and orchestrator). */

export type RunnerStatus = 'stopped' | 'starting' | 'running' | 'error';

export interface RunnerLogLine {
  time: number;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
}

export interface RunnerState {
  status: RunnerStatus;
  port?: number;
  url?: string;
  apiUrl?: string;
  mode?: 'node' | 'command';
  worker?: string;
  frontend?: string | null;
  startedAt?: number;
  error?: string;
  logs: RunnerLogLine[];
}

export const EMPTY_RUNNER: RunnerState = { status: 'stopped', logs: [] };

export type RunnerAction = 'start' | 'stop' | 'restart';

async function runnerUrl(projectId: string): Promise<string> {
  const { ORCHESTRATOR_URL } = await import('./orchestrator');
  return `${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/run`;
}

export async function fetchRunnerState(projectId: string): Promise<RunnerState | null> {
  try {
    const response = await fetch(await runnerUrl(projectId));
    if (!response.ok) return null;
    const data = (await response.json()) as { run?: RunnerState };
    return data?.run ?? null;
  } catch {
    return null;
  }
}

export async function controlRunner(projectId: string, action: RunnerAction): Promise<RunnerState | null> {
  try {
    const response = await fetch(await runnerUrl(projectId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { run?: RunnerState };
    return data?.run ?? null;
  } catch {
    return null;
  }
}

/** Run the generated app's real test files (node --test or npm test) and return parsed results. */
export interface AppTestResult {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'skipped';
  durationMs?: number;
  detail?: string;
}

export interface AppTestRun {
  ranAt: number;
  passed: number;
  failed: number;
  skipped: number;
  results: AppTestResult[];
  output: string;
  command: string;
  error?: string;
}

export async function fetchAppTestRun(projectId: string): Promise<AppTestRun | null> {
  try {
    const response = await fetch(`${await runnerUrl(projectId)}/tests`);
    if (!response.ok) return null;
    const data = (await response.json()) as { run?: AppTestRun | null };
    return data?.run ?? null;
  } catch {
    return null;
  }
}

export async function runAppTests(projectId: string): Promise<AppTestRun | null> {
  try {
    const response = await fetch(`${await runnerUrl(projectId)}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { run?: AppTestRun };
    return data?.run ?? null;
  } catch {
    return null;
  }
}
