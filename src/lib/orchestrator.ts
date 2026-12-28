/** Client for the local Tessera orchestrator (http://127.0.0.1:4317). */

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

export interface OrchestratorEvent {
  id: string;
  kind: 'input' | 'thinking' | 'output' | 'success' | 'error' | 'info' | 'contract' | 'metrics';
  text: string;
  time: number;
  contract?: unknown;
  metrics?: CoopMetrics;
}

export async function fetchOrchestratorHealth(): Promise<OrchestratorHealth | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    const response = await fetch(`${ORCHESTRATOR_URL}/health`, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as OrchestratorHealth;
    return data?.ok ? data : null;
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

export async function sendCoopCommand(projectId: string, command: string, context?: string): Promise<boolean> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/coop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, context }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export interface OrchestratorSession {
  projectId: string;
  busy: boolean;
  opencodeSessionId: string | null;
  agent?: string;
  model?: string | null;
  metrics?: CoopMetrics;
  events: OrchestratorEvent[];
}

export async function fetchProjectSession(projectId: string): Promise<OrchestratorSession | null> {
  try {
    const response = await fetch(`${ORCHESTRATOR_URL}/api/projects/${encodeURIComponent(projectId)}/session`);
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
