/** Client for the local TarasKit orchestrator (http://127.0.0.1:4317). */

import type { SiteReference } from '../types';
import type { CodeFile, CodeManifest, ContractChangeSummary } from './code';
import type { PseudocodeEntry, PseudocodeMap } from './pseudocode';

export const ORCHESTRATOR_URL = 'http://127.0.0.1:4317';

export interface OrchestratorHealth {
  ok: boolean;
  mode: 'opencode' | 'scripted';
  agent?: string;
}

export interface CoopMetrics {
  model: string | null;
  provider: string | null;
  agent: string;
  mode?: 'build' | 'plan';
  tokensIn: number;
  tokensOut: number;
  tokensReasoning: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
  steps: number;
  contextTokens: number;
  contextLimit: number | null;
}

export interface WorkspaceTestResult {
  id: string;
  label?: string;
  status: 'pass' | 'fail' | 'skipped' | 'idle' | 'running';
  detail?: string;
}

export interface WorkspaceTestsPayload {
  ranAt: number;
  passed: number;
  failed: number;
  results: WorkspaceTestResult[];
}

export interface OrchestratorEvent {
  id: string;
  kind: 'input' | 'thinking' | 'output' | 'success' | 'error' | 'info' | 'contract' | 'metrics' | 'code' | 'history' | 'tests';
  text: string;
  time: number;
  contract?: unknown;
  metrics?: CoopMetrics;
  code?: CodeManifest;
  history?: unknown[];
  tests?: WorkspaceTestsPayload;
}

export interface WorkspaceProjectSummary {
  projectId: string;
  title: string;
  updatedAt: number;
  workspaceDir?: string;
  contract: unknown;
}

export interface OpenWorkspaceResult {
  ok: boolean;
  projectId?: string;
  title?: string;
  workspaceDir?: string;
  contract?: unknown;
  error?: string;
}

/** Register an existing workspace folder (any path on disk) with the orchestrator and read its contract. */
export async function openWorkspacePath(dir: string): Promise<OpenWorkspaceResult> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/workspaces/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir }),
    });
    const data = (await response.json().catch(() => null)) as OpenWorkspaceResult | null;
    if (!response.ok || !data?.ok) return { ok: false, error: data?.error || `Could not open workspace (${response.status})` };
    return data;
  } catch {
    return { ok: false, error: 'Orchestrator unreachable — start it to open a workspace folder.' };
  }
}

export async function fetchWorkspaceProjects(): Promise<WorkspaceProjectSummary[]> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects`);
    if (!response.ok) return [];
    const data = (await response.json()) as { projects?: WorkspaceProjectSummary[] };
    return Array.isArray(data?.projects) ? data.projects : [];
  } catch {
    return [];
  }
}

export async function deleteWorkspaceProject(projectId: string): Promise<boolean> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchWorkspaceHistory(projectId: string): Promise<unknown[]> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/history`);
    if (!response.ok) return [];
    const data = (await response.json()) as { entries?: unknown[] };
    return Array.isArray(data?.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

export async function pushHistoryEntry(projectId: string, entry: unknown): Promise<boolean> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchWorkspaceTests(projectId: string): Promise<WorkspaceTestsPayload | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/tests`);
    if (!response.ok) return null;
    const data = (await response.json()) as { tests?: WorkspaceTestsPayload | null };
    return data?.tests ?? null;
  } catch {
    return null;
  }
}

export async function pushTestResults(projectId: string, payload: WorkspaceTestsPayload): Promise<boolean> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export interface CodeState {
  manifest: CodeManifest;
  contractHash: string | null;
  files: CodeFile[];
  changes?: ContractChangeSummary | null;
}

export async function fetchCodeState(projectId: string): Promise<CodeState | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/code`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = (await response.json()) as CodeState;
    return data?.manifest ? data : null;
  } catch {
    return null;
  }
}

export async function fetchPseudocode(projectId: string): Promise<PseudocodeMap | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/pseudocode`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { files?: PseudocodeMap };
    return data?.files && typeof data.files === 'object' ? data.files : {};
  } catch {
    return null;
  }
}

/** Generate pseudocode for one file on request (cached in the workspace by the orchestrator). */
export async function generatePseudocode(
  projectId: string,
  file: string,
  content: string,
): Promise<PseudocodeEntry | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/pseudocode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file, content }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { entry?: PseudocodeEntry };
    return data?.entry && typeof data.entry.text === 'string' ? data.entry : null;
  } catch {
    return null;
  }
}

export async function generateAppCode(
  projectId: string,
  contract: unknown,
  instruction?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contract, ...(instruction ? { instruction } : {}) }),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: data?.error || `HTTP ${response.status}` };
  } catch {
    return { ok: false };
  }
}

/** Accept code-only edits as the new aligned baseline (blueprint stays unchanged). */
export async function acceptCodeDrift(
  projectId: string,
): Promise<{ ok: boolean; manifest?: CodeManifest; error?: string }> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/drift`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await response.json().catch(() => ({}))) as { manifest?: CodeManifest; error?: string };
    if (response.ok && data?.manifest) return { ok: true, manifest: data.manifest };
    return { ok: false, error: data?.error || `HTTP ${response.status}` };
  } catch {
    return { ok: false };
  }
}

export async function fetchOrchestratorHealth(): Promise<OrchestratorHealth | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    const response = await fetch(`${ORCHESTRATOR_URL}/health`, { signal: controller.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as OrchestratorHealth;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchContract(projectId: string): Promise<unknown | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/contract`, {
      cache: 'no-store',
    });
    if (!response.ok || response.status === 204) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

export interface McpConnectInfo {
  projectId: string;
  workspaceDir: string;
  contractFile: string;
  mcpServer: string;
  mcpConfigPath: string;
  opencodeConfigPath: string;
  config: {
    mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }>;
  };
}

export async function fetchMcpConfig(projectId: string): Promise<McpConnectInfo | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/mcp`);
    if (!response.ok) return null;
    const data = (await response.json()) as McpConnectInfo;
    return data?.config ? data : null;
  } catch {
    return null;
  }
}

export async function pushContract(projectId: string, contract: unknown): Promise<boolean> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/contract`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(contract),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function sendCoopCommand(
  projectId: string,
  command: string,
  context?: string,
  mode?: 'build' | 'plan',
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/coop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, context, ...(mode ? { mode } : {}) }),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: data?.error || `HTTP ${response.status}` };
  } catch {
    return { ok: false };
  }
}

/** Switch the orchestrator session between build (apply changes) and plan (read-only). */
export async function setProjectMode(
  projectId: string,
  mode: 'build' | 'plan',
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: data?.error || `HTTP ${response.status}` };
  } catch {
    return { ok: false };
  }
}

/** Ask the orchestrator to fetch a shared reference page and extract its palette/type cues. */
export async function fetchReferenceSite(url: string): Promise<SiteReference | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    const response = await fetch(`${ORCHESTRATOR_URL}/api/design/reference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as SiteReference & { ok?: boolean };
    return data?.ok && Array.isArray(data.colors) ? data : null;
  } catch {
    return null;
  }
}

export interface ModelList {
  models: string[];
  current: string | null;
}

export async function fetchModels(projectId: string): Promise<ModelList | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/models`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as ModelList;
    return Array.isArray(data?.models) ? data : null;
  } catch {
    return null;
  }
}

export interface OrchestratorSession {
  projectId: string;
  busy: boolean;
  opencodeSessionId: string | null;
  agent?: string;
  mode?: 'build' | 'plan';
  model?: string | null;
  metrics?: CoopMetrics;
  events: OrchestratorEvent[];
}

export async function fetchProjectSession(projectId: string): Promise<OrchestratorSession | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/session`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return (await response.json()) as OrchestratorSession;
  } catch {
    return null;
  }
}

export function subscribeProjectEvents(
  projectId: string,
  onEvent: (event: OrchestratorEvent) => void,
): () => void {
  const source = new EventSource(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/events`);
  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as OrchestratorEvent;
      if (event.kind === 'info' && event.text === 'connected') return;
      onEvent(event);
    } catch {
      // ignore malformed events
    }
  };
  return () => source.close();
}
