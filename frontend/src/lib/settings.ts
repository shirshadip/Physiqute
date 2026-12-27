export type ShortcutActionId =
  | "playPause"
  | "reset"
  | "step"
  | "mode3d"
  | "mode2d"
  | "gizmoMove"
  | "gizmoRotate"
  | "gizmoScale"
  | "axisX"
  | "axisY"
  | "axisZ"
  | "toggleSpace"
  | "dropToFloor"
  | "mirrorX"
  | "scaleUp"
  | "scaleDown"
  | "focusSelected"
  | "hideSelected"
  | "unhideAll"
  | "selectAll"
  | "cut"
  | "copy"
  | "paste"
  | "duplicate"
  | "addMenu"
  | "importAsset"
  | "undo"
  | "redo"
  | "save"
  | "addExpression"
  | "deleteSelected"
  | "toggleShortcuts"
  | "closeModal";

export interface ShortcutDefinition {
  id: ShortcutActionId;
  action: string;
  scope: "Global" | "Physics Lab" | "Physics Lab 3D" | "Graphing Studio";
  defaultBinding: string;
  /** Keep active even when typing inside inputs (e.g. Escape, Ctrl+S). */
  allowInInputs?: boolean;
  /** Locked bindings cannot be rebound or disabled (e.g. Escape). */
  locked?: boolean;
}

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  { id: "playPause", action: "Play / Pause simulation or animation", scope: "Global", defaultBinding: "Space" },
  { id: "reset", action: "Reset simulation / camera view", scope: "Global", defaultBinding: "R" },
  { id: "step", action: "Single-step simulation forward (+0.05s)", scope: "Physics Lab", defaultBinding: "." },
  { id: "mode3d", action: "Switch to 3D mode", scope: "Physics Lab", defaultBinding: "1" },
  { id: "mode2d", action: "Switch to 2D mode", scope: "Physics Lab", defaultBinding: "2" },
  { id: "gizmoMove", action: "Move gizmo (translate)", scope: "Physics Lab 3D", defaultBinding: "G" },
  { id: "gizmoRotate", action: "Rotate gizmo", scope: "Physics Lab 3D", defaultBinding: "T" },
  { id: "gizmoScale", action: "Scale gizmo", scope: "Physics Lab 3D", defaultBinding: "S" },
  { id: "axisX", action: "Lock transform to X axis (Shift+X = YZ plane)", scope: "Physics Lab 3D", defaultBinding: "X" },
  { id: "axisY", action: "Lock transform to Y axis (Shift+Y = XZ plane)", scope: "Physics Lab 3D", defaultBinding: "Y" },
  { id: "axisZ", action: "Lock transform to Z axis (Shift+Z = XY plane)", scope: "Physics Lab 3D", defaultBinding: "Z" },
  { id: "toggleSpace", action: "Toggle World / Local transform space", scope: "Physics Lab 3D", defaultBinding: "L" },
  { id: "dropToFloor", action: "Drop selected object onto floor", scope: "Physics Lab", defaultBinding: "End" },
  { id: "mirrorX", action: "Mirror selected object across X=0", scope: "Physics Lab", defaultBinding: "Ctrl+M" },
  { id: "scaleUp", action: "Scale selected larger (×1.25)", scope: "Physics Lab", defaultBinding: "]" },
  { id: "scaleDown", action: "Scale selected smaller (×0.8)", scope: "Physics Lab", defaultBinding: "[" },
  { id: "focusSelected", action: "Focus camera on selected object", scope: "Physics Lab 3D", defaultBinding: "F" },
  { id: "hideSelected", action: "Hide selected object(s)", scope: "Physics Lab", defaultBinding: "H" },
  { id: "unhideAll", action: "Unhide all objects", scope: "Physics Lab", defaultBinding: "Alt+H" },
  { id: "addMenu", action: "Open quick Add menu (Blender-style)", scope: "Global", defaultBinding: "Shift+A" },
  { id: "importAsset", action: "Import 3D model (GLB/GLTF/OBJ/STL/FBX/PLY)", scope: "Physics Lab", defaultBinding: "Ctrl+I" },
  { id: "duplicate", action: "Duplicate selected (Blender-style)", scope: "Global", defaultBinding: "Shift+D" },
  { id: "selectAll", action: "Select all objects / expressions", scope: "Global", defaultBinding: "Ctrl+A" },
  { id: "copy", action: "Copy selected object / expression", scope: "Global", defaultBinding: "Ctrl+C" },
  { id: "cut", action: "Cut selected object / expression", scope: "Global", defaultBinding: "Ctrl+X" },
  { id: "paste", action: "Paste from clipboard", scope: "Global", defaultBinding: "Ctrl+V" },
  { id: "undo", action: "Undo last change", scope: "Global", defaultBinding: "Ctrl+Z" },
  { id: "redo", action: "Redo last undone change", scope: "Global", defaultBinding: "Ctrl+Shift+Z" },
  { id: "save", action: "Save / Open Projects modal", scope: "Global", defaultBinding: "Ctrl+S", allowInInputs: true },
  { id: "addExpression", action: "Add new expression", scope: "Graphing Studio", defaultBinding: "Ctrl+Enter", allowInInputs: true },
  { id: "deleteSelected", action: "Delete selected object / expression", scope: "Global", defaultBinding: "Delete" },
  { id: "toggleShortcuts", action: "Open Keyboard Shortcuts dialog", scope: "Global", defaultBinding: "?" },
  { id: "closeModal", action: "Close open modal, drawer, or cancel recording", scope: "Global", defaultBinding: "Escape", allowInInputs: true, locked: true },
] as const;

export type ShortcutBindings = Record<ShortcutActionId, string>;

export const DEFAULT_SHORTCUT_BINDINGS: ShortcutBindings = SHORTCUT_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def.defaultBinding;
    return acc;
  },
  {} as ShortcutBindings
);

export interface AppSettings {
  theme: "dark" | "light";
  defaultViewMode: "auto" | "3d" | "2d";
  defaultGravity: number;
  preferredUnits: "SI" | "Imperial";
  showGridByDefault: boolean;
  showRegionsByDefault: boolean;
  showFieldsByDefault: boolean;
  showVectorsByDefault: boolean;
  showTrailsByDefault: boolean;
  showLabelsByDefault: boolean;
  keyboardShortcutsEnabled: boolean;
  shortcuts: ShortcutBindings;
  autoSaveEnabled: boolean;
  simulationRateHz: 60 | 120;
  panelSizes: {
    leftWidth: number;
    rightWidth: number;
    bottomHeight: number;
  };
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: "dark",
  defaultViewMode: "auto",
  defaultGravity: -9.81,
  preferredUnits: "SI",
  showGridByDefault: true,
  showRegionsByDefault: true,
  showFieldsByDefault: true,
  showVectorsByDefault: true,
  showTrailsByDefault: true,
  showLabelsByDefault: true,
  keyboardShortcutsEnabled: true,
  shortcuts: { ...DEFAULT_SHORTCUT_BINDINGS },
  autoSaveEnabled: true,
  simulationRateHz: 120,
  panelSizes: {
    leftWidth: 244,
    rightWidth: 284,
    bottomHeight: 190,
  },
};

export const SETTINGS_KEY = "physiqute_app_settings_v1";
export const SETTINGS_CHANGED_EVENT = "physiqute-settings-changed";

export function loadAppSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_APP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      shortcuts: {
        ...DEFAULT_SHORTCUT_BINDINGS,
        ...(parsed.shortcuts ?? {}),
      },
      panelSizes: {
        ...DEFAULT_APP_SETTINGS.panelSizes,
        ...(parsed.panelSizes ?? {}),
      },
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(next: AppSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent<AppSettings>(SETTINGS_CHANGED_EVENT, { detail: next }));
  } catch {
    // ignore quota errors
  }
}

export function resetAppSettings(): AppSettings {
  const fresh: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    shortcuts: { ...DEFAULT_SHORTCUT_BINDINGS },
    panelSizes: { ...DEFAULT_APP_SETTINGS.panelSizes },
  };
  saveAppSettings(fresh);
  return fresh;
}

/** Subscribe to settings changes from the same tab or another tab. */
export function subscribeAppSettings(onChange: (settings: AppSettings) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<AppSettings>).detail;
    onChange(detail ?? loadAppSettings());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === SETTINGS_KEY) onChange(loadAppSettings());
  };
  window.addEventListener(SETTINGS_CHANGED_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SETTINGS_CHANGED_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Convert a KeyboardEvent into a canonical binding string such as
 * "Ctrl+Shift+Z", "Space", "R", ".", "1", "Delete", or "?".
 * Returns null if only modifier keys are pressed.
 */
export function formatEventToBinding(e: KeyboardEvent): string | null {
  const rawKey = e.key;
  if (
    rawKey === "Control" ||
    rawKey === "Shift" ||
    rawKey === "Alt" ||
    rawKey === "Meta" ||
    rawKey === "OS" ||
    rawKey === "CapsLock"
  ) {
    return null;
  }

  let keyPart: string;
  if (e.code === "Space" || rawKey === " ") {
    keyPart = "Space";
  } else if (rawKey === "Esc" || rawKey === "Escape") {
    keyPart = "Escape";
  } else if (rawKey === "Del" || rawKey === "Delete") {
    keyPart = "Delete";
  } else if (rawKey === "Enter") {
    keyPart = "Enter";
  } else if (rawKey === "Backspace") {
    keyPart = "Backspace";
  } else if (rawKey === "?") {
    return e.ctrlKey || e.metaKey || e.altKey ? `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}?` : "?";
  } else if (rawKey.length === 1) {
    keyPart = rawKey.toUpperCase();
  } else {
    keyPart = rawKey;
  }

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  parts.push(keyPart);
  return parts.join("+");
}

function keyMatchesToken(e: KeyboardEvent, token: string): boolean {
  const t = token.toLowerCase();
  const k = e.key.toLowerCase();
  if (t === "space") return e.code === "Space" || e.key === " ";
  if (t === "escape" || t === "esc") return k === "escape" || k === "esc" || e.code === "Escape";
  if (t === "delete" || t === "del") return k === "delete" || k === "del" || e.code === "Delete";
  if (t === "backspace") return k === "backspace" || e.code === "Backspace";
  if (t === "enter") return k === "enter" || e.code === "Enter";
  if (t === "?") return e.key === "?" || (e.shiftKey && e.code === "Slash");
  if (t === ".") return e.key === "." || e.code === "Period";
  if (t.length === 1 && t >= "a" && t <= "z") {
    return k === t || e.code === `Key${t.toUpperCase()}`;
  }
  if (t.length === 1 && t >= "0" && t <= "9") {
    return k === t || e.code === `Digit${t}`;
  }
  return k === t || e.code.toLowerCase() === t;
}

/** Match a KeyboardEvent reliably against a canonical shortcut string (e.g. "Ctrl+Shift+Z"). */
export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  const trimmed = binding.trim();
  if (trimmed === "?") {
    return !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "?" || (e.shiftKey && e.code === "Slash"));
  }
  if (trimmed === "+" || trimmed === "=") {
    return !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === trimmed);
  }

  const tokens = trimmed.split("+").map((part) => part.trim()).filter(Boolean);
  if (tokens.length === 0) return false;

  let wantCtrl = false;
  let wantAlt = false;
  let wantShift = false;
  let mainToken = "";

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === "ctrl" || lower === "cmd" || lower === "control" || lower === "meta") {
      wantCtrl = true;
    } else if (lower === "alt" || lower === "option") {
      wantAlt = true;
    } else if (lower === "shift") {
      wantShift = true;
    } else {
      mainToken = tok;
    }
  }

  if (!mainToken) return false;
  const hasCtrl = e.ctrlKey || e.metaKey;
  if (hasCtrl !== wantCtrl) return false;
  if (e.altKey !== wantAlt) return false;
  if (e.shiftKey !== wantShift) return false;
  return keyMatchesToken(e, mainToken);
}

/** Detect duplicate shortcut bindings (returns Map of binding -> conflicting action ids). */
export function findShortcutConflicts(bindings: ShortcutBindings): Record<ShortcutActionId, string[]> {
  const byKey = new Map<string, ShortcutActionId[]>();
  for (const def of SHORTCUT_DEFINITIONS) {
    const key = (bindings[def.id] || "").trim().toLowerCase();
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push(def.id);
    byKey.set(key, list);
  }
  const conflicts = {} as Record<ShortcutActionId, string[]>;
  for (const def of SHORTCUT_DEFINITIONS) {
    const key = (bindings[def.id] || "").trim().toLowerCase();
    const list = key ? byKey.get(key) ?? [] : [];
    conflicts[def.id] = list.length > 1 ? list.filter((id) => id !== def.id) : [];
  }
  return conflicts;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function getEffectiveShortcuts(bindings: ShortcutBindings) {
  return SHORTCUT_DEFINITIONS.map((def) => ({
    ...def,
    keys: bindings[def.id] || def.defaultBinding,
  }));
}

/** Default shortcut list kept for convenience exports. */
export const KEYBOARD_SHORTCUTS = getEffectiveShortcuts(DEFAULT_SHORTCUT_BINDINGS);
