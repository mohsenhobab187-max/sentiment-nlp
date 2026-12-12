import { ProjectRecord } from '../types/farsiInsight';

const LOCAL_STORAGE_KEY = 'farsi_insight_projects_v1';

export async function loadAllProjects(): Promise<ProjectRecord[]> {
  let localProjects: ProjectRecord[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) localProjects = JSON.parse(raw);
  } catch {
    localProjects = [];
  }

  try {
    const res = await fetch('/api/projects');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        return data.projects;
      }
    }
  } catch {
    // Offline/local fallback
  }
  return localProjects;
}

export async function saveProjectRecord(project: ProjectRecord): Promise<void> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const list: ProjectRecord[] = raw ? JSON.parse(raw) : [];
    const idx = list.findIndex((p) => p.id === project.id);
    if (idx >= 0) list[idx] = project;
    else list.unshift(project);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }

  try {
    await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project),
    });
  } catch {
    // Offline fallback stays intact
  }
}

export async function deleteProjectRecord(projectId: string): Promise<void> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const list: ProjectRecord[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list.filter((p) => p.id !== projectId)));
  } catch {
    // Ignore
  }

  try {
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' });
  } catch {
    // Ignore
  }
}
