/**
 * Versioned local project persistence, JSON import/export, and CSV telemetry export.
 * Strictly validates imported JSON as pure declarative data (no executable code).
 */

import { cloneScene, type ExperimentScene } from "./scene-types";

export const CURRENT_SCHEMA_VERSION = "2.0.0-draft";
const STORAGE_KEY = "physiqute_saved_projects_v1";
export const AUTOSAVE_DRAFT_KEY = "physiqute_autosave_scene_v1";

export interface WorkspaceDraft {
  savedAt: string;
  schemaVersion: string;
  scene: ExperimentScene;
  viewMode: "3d" | "2d";
  sphMode?: boolean;
  selectedId?: string | null;
  selectedKind?: "object" | "environment" | "field" | "constraint" | null;
  overlays?: {
    grid: boolean;
    vectors: boolean;
    fields: boolean;
    regions: boolean;
    trails: boolean;
    labels: boolean;
    colliders?: boolean;
    com?: boolean;
  };
}

export function saveWorkspaceDraft(draft: Omit<WorkspaceDraft, "savedAt" | "schemaVersion">): void {
  if (typeof window === "undefined") return;
  try {
    const payload: WorkspaceDraft = {
      ...draft,
      savedAt: new Date().toISOString(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      scene: cloneScene(draft.scene),
    };
    window.localStorage.setItem(AUTOSAVE_DRAFT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadWorkspaceDraft(): WorkspaceDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceDraft>;
    if (!parsed || typeof parsed !== "object" || !parsed.scene) return null;
    const validated = validateImportedScene(parsed.scene);
    return {
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
      schemaVersion: typeof parsed.schemaVersion === "string" ? parsed.schemaVersion : CURRENT_SCHEMA_VERSION,
      scene: validated,
      viewMode: parsed.viewMode === "2d" ? "2d" : "3d",
      sphMode: Boolean(parsed.sphMode),
      selectedId: typeof parsed.selectedId === "string" ? parsed.selectedId : null,
      selectedKind: parsed.selectedKind ?? null,
      overlays: parsed.overlays,
    };
  } catch {
    return null;
  }
}

export function clearWorkspaceDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTOSAVE_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  updatedAt: string;
  schemaVersion: string;
  scene: ExperimentScene;
}

export function listSavedProjects(): SavedProjectRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjectLocal(scene: ExperimentScene, nameOverride?: string): SavedProjectRecord {
  const list = listSavedProjects();
  const record: SavedProjectRecord = {
    id: scene.id,
    name: (nameOverride ?? scene.name).trim() || "Untitled Experiment",
    updatedAt: new Date().toISOString(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    scene: cloneScene({ ...scene, name: (nameOverride ?? scene.name).trim() || scene.name }),
  };
  const idx = list.findIndex((p) => p.id === record.id);
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  }
  return record;
}

export function deleteProjectLocal(id: string): void {
  if (typeof window === "undefined") return;
  const next = listSavedProjects().filter((p) => p.id !== id);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function duplicateProjectLocal(scene: ExperimentScene): SavedProjectRecord {
  const copy = cloneScene(scene);
  copy.id = `proj_${Date.now()}`;
  copy.name = `${scene.name} (Copy)`;
  return saveProjectLocal(copy);
}

/** Validates an imported scene JSON strictly without executing anything. */
export function validateImportedScene(raw: unknown): ExperimentScene {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid experiment file: root must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  // Handle wrapped SavedProjectRecord or raw ExperimentScene
  const candidate = (obj.scene && typeof obj.scene === "object" ? obj.scene : obj) as Record<string, unknown>;

  if (typeof candidate.id !== "string" || typeof candidate.name !== "string") {
    throw new Error("Invalid experiment file: missing string 'id' or 'name'.");
  }
  if (!Array.isArray(candidate.objects) || !Array.isArray(candidate.environments) || !Array.isArray(candidate.fields)) {
    throw new Error("Invalid experiment file: 'objects', 'environments', and 'fields' arrays are required.");
  }
  if (candidate.objects.length > 250 || candidate.environments.length > 50 || candidate.fields.length > 50) {
    throw new Error("Experiment exceeds client safety limits (max 250 objects, 50 regions, 50 fields).");
  }
  const scene = cloneScene(candidate as unknown as ExperimentScene);
  if (!Array.isArray(scene.constraints)) scene.constraints = [];
  if (typeof scene.floorY !== "number" || !Number.isFinite(scene.floorY)) scene.floorY = 0;
  if (!Array.isArray(scene.worldBoundsX)) scene.worldBoundsX = [-7.5, 7.5];
  if (!scene.schemaVersion) scene.schemaVersion = CURRENT_SCHEMA_VERSION;
  return scene;
}

export function exportSceneJson(scene: ExperimentScene): string {
  return JSON.stringify(
    {
      format: "physiqute-experiment",
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      scene,
    },
    null,
    2
  );
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  if (typeof document === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface TelemetrySample {
  t: number;
  x: number;
  y: number;
  z: number;
  speed: number;
  accel: number;
  ke: number;
  pe: number;
  totalE: number;
  momentumX: number;
  momentumY: number;
}

export function telemetryToCsv(samples: TelemetrySample[]): string {
  const header = "time_s,pos_x_m,pos_y_m,pos_z_m,speed_m_s,accel_m_s2,kinetic_J,potential_J,total_energy_J,momentum_x,momentum_y";
  const rows = samples.map((s) =>
    [
      s.t.toFixed(4),
      s.x.toFixed(4),
      s.y.toFixed(4),
      s.z.toFixed(4),
      s.speed.toFixed(4),
      s.accel.toFixed(4),
      s.ke.toFixed(4),
      s.pe.toFixed(4),
      s.totalE.toFixed(4),
      s.momentumX.toFixed(4),
      s.momentumY.toFixed(4),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}
