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
  mode?: 'node' | 'command' | 'wrangler';
  configSource?: string;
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


/* ------------------------------------------------------------------ */
/* App health strip + deploy/share                                     */
/* ------------------------------------------------------------------ */

export type HealthLevel = 'ok' | 'warn' | 'bad' | 'idle';

export interface AppHealth {
  aligned: 'aligned' | 'stale' | 'none' | 'generating' | 'error';
  /** Code edited in app/ since the last aligned snapshot without a matching blueprint change. */
  drift?: { files: string[] };
  boot: 'running' | 'stopped' | 'starting' | 'error';
  schema: 'ready' | 'missing' | 'not-required' | 'error';
  tests: { status: 'pass' | 'fail' | 'none'; passed: number; failed: number; ranAt?: number };
  orphans: { count: number; files: string[] };
  git: { state: 'clean' | 'dirty' | 'no-repo'; lastCommit?: string; message?: string };
  checkedAt: number;
}

export async function fetchAppHealth(projectId: string): Promise<AppHealth | null> {
  try {
    const { ORCHESTRATOR_URL } = await import('./orchestrator');
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/health`);
    if (!response.ok) return null;
    const data = (await response.json()) as { health?: AppHealth };
    return data?.health ?? null;
  } catch {
    return null;
  }
}

export interface DeployState {
  status: 'none' | 'deploying' | 'ready' | 'error';
  url?: string;
  workerName?: string;
  deployedAt?: number;
  error?: string;
  logs?: string[];
}

export const EMPTY_DEPLOY: DeployState = { status: 'none' };

async function deployUrl(projectId: string): Promise<string> {
  const { ORCHESTRATOR_URL } = await import('./orchestrator');
  return `${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/deploy`;
}

export async function fetchDeployState(projectId: string): Promise<DeployState | null> {
  try {
    const response = await fetch(await deployUrl(projectId));
    if (!response.ok) return null;
    const data = (await response.json()) as { deploy?: DeployState };
    return data?.deploy ?? null;
  } catch {
    return null;
  }
}

export async function deployProject(projectId: string): Promise<DeployState | null> {
  try {
    const response = await fetch(await deployUrl(projectId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deploy' }),
    });
    const data = (await response.json().catch(() => null)) as { deploy?: DeployState; error?: string } | null;
    if (!response.ok) {
      return data?.deploy ?? { status: 'error', error: data?.error || `Deploy failed (${response.status})` };
    }
    return data?.deploy ?? null;
  } catch {
    return { status: 'error', error: 'Orchestrator unreachable — cannot deploy.' };
  }
}

export async function deleteDeployment(projectId: string): Promise<DeployState | null> {
  try {
    const response = await fetch(await deployUrl(projectId), { method: 'DELETE' });
    if (!response.ok) return null;
    const data = (await response.json()) as { deploy?: DeployState };
    return data?.deploy ?? null;
  } catch {
    return null;
  }
}
