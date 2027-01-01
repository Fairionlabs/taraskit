import type { CommitEntry, ProjectSnapshot } from '../types';

const PROJECTS_KEY = 'taraskit:projects:v1';
export const MAX_PROJECTS = 12;

export interface StoredProject {
  id: string;
  title: string;
  updatedAt: number;
  snapshot: ProjectSnapshot;
  history: CommitEntry[];
}

export function newProjectId(): string {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function loadProjects(): StoredProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredProject[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => Boolean(entry && typeof entry.id === 'string' && entry.snapshot))
      .map((entry) => ({
        id: entry.id,
        title: typeof entry.title === 'string' ? entry.title : 'Untitled project',
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
        snapshot: entry.snapshot,
        history: Array.isArray(entry.history) ? entry.history : [],
      }));
  } catch {
    return [];
  }
}

export function saveProjects(projects: StoredProject[]): void {
  try {
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects.slice(0, MAX_PROJECTS)));
  } catch {
    // Project registry is a convenience; storage quota must never break the studio.
  }
}

export function upsertProject(projects: StoredProject[], project: StoredProject): StoredProject[] {
  const rest = projects.filter((entry) => entry.id !== project.id);
  return [project, ...rest].slice(0, MAX_PROJECTS);
}
