import type { GraphProject } from "./types";

const GRAPH_STORAGE_KEY = "physiqute_graph_projects_v1";

export interface SavedGraphRecord {
  id: string;
  name: string;
  updatedAt: string;
  project: GraphProject;
}

export function listGraphProjects(): SavedGraphRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GRAPH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGraphProject(project: GraphProject): SavedGraphRecord {
  const list = listGraphProjects();
  const record: SavedGraphRecord = {
    id: project.id,
    name: project.name.trim() || "Untitled Graph",
    updatedAt: new Date().toISOString(),
    project: JSON.parse(JSON.stringify(project)) as GraphProject,
  };
  const idx = list.findIndex((r) => r.id === record.id);
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(GRAPH_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  }
  return record;
}

export function deleteGraphProject(id: string): void {
  if (typeof window === "undefined") return;
  const next = listGraphProjects().filter((r) => r.id !== id);
  window.localStorage.setItem(GRAPH_STORAGE_KEY, JSON.stringify(next));
}

export function validateGraphProjectJson(raw: unknown): GraphProject {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid graph project JSON.");
  }
  const obj = raw as Record<string, unknown>;
  const candidate = (obj.project && typeof obj.project === "object" ? obj.project : obj) as Record<string, unknown>;
  if (typeof candidate.id !== "string" || !Array.isArray(candidate.expressions)) {
    throw new Error("Graph project missing required 'id' or 'expressions'.");
  }
  return JSON.parse(JSON.stringify(candidate)) as GraphProject;
}
