"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  FolderOpen,
  Keyboard,
  LineChart,
  Lock,
  Moon,
  Plus,
  Redo2,
  Scissors,
  Search,
  Settings,
  Sun,
  Undo2,
  Unlock,
  Upload,
} from "lucide-react";
import { importAssetFile, type LoadedAssetEntry } from "@/lib/assetLoader";
import { estimateMassFromDensity } from "@/lib/assetUnits";
import { publishSimulationTelemetry } from "@/graphing/physicsBridge";
import {
  computeObjectForces,
  resetScenePositions,
  stepSceneFixed,
  stepScenePhysics,
} from "@/lib/engine-2d";
import { HistoryStack } from "@/lib/history";
import {
  clearWorkspaceDraft,
  loadWorkspaceDraft,
  saveWorkspaceDraft,
  type TelemetrySample,
} from "@/lib/persistence";
import {
  buildPresetScenes,
  createBlankScene,
  createEnvironment,
  createField,
  createObjectFromCatalog,
  ENVIRONMENT_CATALOG,
  FIELD_CATALOG,
  MATERIAL_PRESETS,
  nextId,
  OBJECT_CATALOG,
} from "@/lib/presets";
import {
  cloneScene,
  vecMag,
  type EnvironmentRegion,
  type ExperimentScene,
  type ForceBreakdown,
  type ObjectCategory,
  type PhysicalField,
  type PhysicalObject,
  type SelectedEntity,
  type TrailPoint,
} from "@/lib/scene-types";
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_SHORTCUT_BINDINGS,
  isTypingTarget,
  loadAppSettings,
  matchesShortcut,
  saveAppSettings,
  subscribeAppSettings,
  type AppSettings,
} from "@/lib/settings";
import { computeConservationReport, SphFluid2D, SphFluid3D } from "@/physics";
import { AddMenuModal, type AddMenuItem } from "./AddMenuModal";
import { EquationPanel } from "./EquationPanel";
import { ErrorBoundary } from "./ErrorBoundary";
import {
  EyeIcon,
  MenuIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  ShapeIcon,
  SlidersIcon,
  StepIcon,
  TrashIcon,
} from "./Icons";
import { ImportAssetModal } from "./ImportAssetModal";
import { InspectorPanel, type LivePhysicsAction } from "./InspectorPanel";
import { ProjectModal } from "./ProjectModal";
import { ResizeHandle } from "./ResizeHandle";
import { ShortcutsModal } from "./ShortcutsModal";
import { SphViewport } from "./SphViewport";
import { TelemetryGraphs } from "./TelemetryGraphs";
import { Button } from "./ui/button";
import { Viewport2D, type OverlayFlags } from "./Viewport2D";
import type { AxisLock, RapierCommandHandle, TransformSpace } from "./Viewport3D";

const Viewport3D = dynamic(
  () => import("./Viewport3D").then((m) => m.Viewport3D),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-[var(--canvas-bg)] text-xs font-mono text-[var(--fg-muted)]">
        Loading 3D Three.js + Rapier WASM viewport…
      </div>
    ),
  }
);

const FIXED_DT = 1 / 120;

export function PhysiquteStudio() {
  const presets = useMemo(() => buildPresetScenes(), []);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [darkMode, setDarkMode] = useState(true);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [gizmoMode, setGizmoMode] = useState<"translate" | "rotate" | "scale">("translate");
  const [axisLock, setAxisLock] = useState<AxisLock>("all");
  const [transformSpace, setTransformSpace] = useState<TransformSpace>("world");
  const [modalNumeric, setModalNumeric] = useState("");
  const [sceneId, setSceneId] = useState(presets[0].id);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [uiScene, setUiScene] = useState<ExperimentScene>(() => cloneScene(presets[0]));
  const [selected, setSelected] = useState<SelectedEntity | null>({
    kind: "object",
    id: presets[0].objects[0].id,
  });
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([
    presets[0].objects[0].id,
  ]);

  const [leftTab, setLeftTab] = useState<"add" | "outliner">("add");
  const [exprTab, setExprTab] = useState<
    "equations" | "graphs" | "forces" | "interactions" | "conservation" | "values"
  >("equations");
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [exprDrawerOpen, setExprDrawerOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [outlinerQuery, setOutlinerQuery] = useState("");
  const [focusSeq, setFocusSeq] = useState(0);
  const [panelSizes, setPanelSizes] = useState(DEFAULT_APP_SETTINGS.panelSizes);

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [simTime, setSimTime] = useState(0);
  const [sphMode, setSphMode] = useState(false);
  const [overlays, setOverlays] = useState<OverlayFlags>({
    grid: true,
    vectors: true,
    fields: true,
    regions: true,
    trails: true,
    labels: true,
    colliders: false,
    com: false,
  });

  const [forcesSnap, setForcesSnap] = useState<Record<string, ForceBreakdown>>({});
  const [samples, setSamples] = useState<TelemetrySample[]>([]);
  const [initialEnergy, setInitialEnergy] = useState<number | null>(null);
  const [shortcutToast, setShortcutToast] = useState<string>("");

  const sceneRef = useRef<ExperimentScene>(cloneScene(presets[0]));
  const forcesRef = useRef<Record<string, ForceBreakdown>>({});
  const trailsRef = useRef<Record<string, TrailPoint[]>>({});
  const timeRef = useRef(0);
  const draggedObjectRef = useRef<string | null>(null);
  const accumRef = useRef(0);
  const lastRafRef = useRef<number | null>(null);
  const lastHudSyncRef = useRef(0);
  const trailTickRef = useRef(0);
  const fixedDtRef = useRef(FIXED_DT);
  const settingsRef = useRef<AppSettings>(DEFAULT_APP_SETTINGS);
  const toastTimerRef = useRef<number | null>(null);
  const hasHydratedRef = useRef(false);
  const rapierCmdRef = useRef<RapierCommandHandle | null>(null);
  const clipboardRef = useRef<{
    objects: PhysicalObject[];
    constraints: ExperimentScene["constraints"];
    environments: EnvironmentRegion[];
    fields: PhysicalField[];
  } | null>(null);
  const sph2dRef = useRef<SphFluid2D>(new SphFluid2D(360));
  const sph3dRef = useRef<SphFluid3D>(new SphFluid3D(420));
  const historyRef = useRef<HistoryStack<ExperimentScene>>(new HistoryStack(25));

  const flashShortcut = useCallback((label: string) => {
    setShortcutToast(label);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setShortcutToast(""), 1200);
  }, []);

  // Hydrate persisted app settings after mount & subscribe to live updates
  useEffect(() => {
    const id = window.setTimeout(() => {
      const loaded = loadAppSettings();
      settingsRef.current = loaded;
      fixedDtRef.current = loaded.simulationRateHz === 60 ? 1 / 60 : 1 / 120;
      setSettings(loaded);
      setDarkMode(loaded.theme === "dark");
      setPanelSizes(loaded.panelSizes);
      setOverlays({
        grid: loaded.showGridByDefault,
        regions: loaded.showRegionsByDefault,
        fields: loaded.showFieldsByDefault,
        vectors: loaded.showVectorsByDefault,
        trails: loaded.showTrailsByDefault,
        labels: loaded.showLabelsByDefault,
      });
      if (loaded.defaultViewMode === "2d") {
        setViewMode("2d");
      } else if (loaded.defaultViewMode === "3d") {
        setViewMode("3d");
      } else if (window.innerWidth < 768) {
        setViewMode("2d");
      }

      // Restore auto-saved browser workspace draft when available
      if (loaded.autoSaveEnabled) {
        const draft = loadWorkspaceDraft();
        if (draft) {
          sceneRef.current = cloneScene(draft.scene);
          setUiScene(cloneScene(draft.scene));
          setSceneId(draft.scene.id);
          setSceneVersion((v) => v + 1);
          setSphMode(Boolean(draft.sphMode));
          if (draft.overlays) setOverlays((prev) => ({ ...prev, ...draft.overlays }));
          if (draft.selectedId && draft.selectedKind) {
            setSelected({ kind: draft.selectedKind, id: draft.selectedId });
            setMultiSelectedIds([draft.selectedId]);
          } else {
            setSelected(draft.scene.objects[0] ? { kind: "object", id: draft.scene.objects[0].id } : null);
            setMultiSelectedIds(draft.scene.objects[0] ? [draft.scene.objects[0].id] : []);
          }
          if (draft.viewMode === "2d" || draft.viewMode === "3d") {
            setViewMode(draft.viewMode);
          }
          flashShortcut(`Restored saved draft (${draft.scene.name})`);
        }
      }
      hasHydratedRef.current = true;
    }, 0);
    const unsub = subscribeAppSettings((next) => {
      settingsRef.current = next;
      fixedDtRef.current = next.simulationRateHz === 60 ? 1 / 60 : 1 / 120;
      setSettings(next);
      setDarkMode(next.theme === "dark");
      setPanelSizes(next.panelSizes);
    });
    return () => {
      window.clearTimeout(id);
      unsub();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [flashShortcut]);

  // Reliable browser auto-save (saves on edit/pause, throttled ~1.2s while playing, plus beforeunload)
  useEffect(() => {
    if (!hasHydratedRef.current || !settings.autoSaveEnabled) return;
    const persistNow = () => {
      saveWorkspaceDraft({
        scene: sceneRef.current,
        viewMode,
        sphMode,
        selectedId: selected?.id ?? null,
        selectedKind: selected?.kind ?? null,
        overlays,
      });
    };
    const id = window.setInterval(persistNow, 1200);
    window.addEventListener("beforeunload", persistNow);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("beforeunload", persistNow);
    };
  }, [viewMode, sphMode, selected, overlays, settings.autoSaveEnabled]);

  // Also save immediately when structural edits happen while paused
  useEffect(() => {
    if (!hasHydratedRef.current || !settings.autoSaveEnabled) return;
    saveWorkspaceDraft({
      scene: sceneRef.current,
      viewMode,
      sphMode,
      selectedId: selected?.id ?? null,
      selectedKind: selected?.kind ?? null,
      overlays,
    });
  }, [sceneVersion, viewMode, sphMode, selected, overlays, settings.autoSaveEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      const updated: AppSettings = { ...settingsRef.current, theme: next ? "dark" : "light" };
      settingsRef.current = updated;
      setSettings(updated);
      saveAppSettings(updated);
      return next;
    });
  }, []);

  const persistPanelSizes = useCallback((nextSizes: AppSettings["panelSizes"]) => {
    const updated: AppSettings = { ...settingsRef.current, panelSizes: nextSizes };
    settingsRef.current = updated;
    if (updated.autoSaveEnabled) saveAppSettings(updated);
  }, []);

  const handleResizeLeft = useCallback(
    (delta: number) => {
      setPanelSizes((prev) => {
        const next = { ...prev, leftWidth: Math.min(420, Math.max(190, prev.leftWidth + delta)) };
        persistPanelSizes(next);
        return next;
      });
    },
    [persistPanelSizes]
  );

  const handleResizeRight = useCallback(
    (delta: number) => {
      setPanelSizes((prev) => {
        const next = { ...prev, rightWidth: Math.min(440, Math.max(230, prev.rightWidth - delta)) };
        persistPanelSizes(next);
        return next;
      });
    },
    [persistPanelSizes]
  );

  const handleResizeBottom = useCallback(
    (delta: number) => {
      setPanelSizes((prev) => {
        const next = { ...prev, bottomHeight: Math.min(420, Math.max(120, prev.bottomHeight - delta)) };
        persistPanelSizes(next);
        return next;
      });
    },
    [persistPanelSizes]
  );

  const toggleOverlay = useCallback((key: keyof OverlayFlags) => {
    setOverlays((o) => ({ ...o, [key]: !o[key] }));
  }, []);

  const recomputeForces = useCallback(() => {
    const out: Record<string, ForceBreakdown> = {};
    for (const obj of sceneRef.current.objects) {
      out[obj.id] = computeObjectForces(obj, sceneRef.current, fixedDtRef.current);
    }
    forcesRef.current = out;
    setForcesSnap(out);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(recomputeForces, 0);
    return () => window.clearTimeout(t);
  }, [recomputeForces]);

  const recordSample = useCallback((t: number) => {
    const target = sceneRef.current.objects.find((o) => !o.physics.isStatic) ?? sceneRef.current.objects[0];
    if (!target) return;
    const f = forcesRef.current[target.id];
    const sample: TelemetrySample = {
      t,
      x: target.physics.position.x,
      y: target.physics.position.y,
      z: target.physics.position.z,
      speed: vecMag(target.physics.velocity),
      accel: vecMag(target.physics.acceleration),
      ke: f?.kineticEnergy ?? 0,
      pe: f?.potentialEnergy ?? 0,
      totalE: (f?.kineticEnergy ?? 0) + (f?.potentialEnergy ?? 0),
      momentumX: target.physics.mass * target.physics.velocity.x,
      momentumY: target.physics.mass * target.physics.velocity.y,
    };
    setSamples((prev) => {
      const next = prev.length > 220 ? [...prev.slice(-220), sample] : [...prev, sample];
      publishSimulationTelemetry({
        objectName: target.name,
        sceneName: sceneRef.current.name,
        updatedAt: Date.now(),
        samples: next,
      });
      return next;
    });
  }, []);

  // Fixed-timestep 120 Hz physics loop for 2D mode (3D mode steps Rapier inside R3F useFrame)
  useEffect(() => {
    if (!playing || viewMode === "3d" || sphMode) {
      lastRafRef.current = null;
      return;
    }
    let rafId = 0;

    const tick = (now: number) => {
      if (lastRafRef.current !== null) {
        const frameDt = Math.min(0.033, Math.max(0, (now - lastRafRef.current) / 1000));
        accumRef.current += frameDt * speed;

        let stepped = false;
        let subCount = 0;
        const stepDt = fixedDtRef.current;
        while (accumRef.current >= stepDt && subCount < 8) {
          forcesRef.current = stepSceneFixed(sceneRef.current, stepDt, draggedObjectRef.current);
          timeRef.current += stepDt;
          accumRef.current -= stepDt;
          stepped = true;
          subCount++;
        }

        if (stepped) {
          trailTickRef.current += 1;
          if (trailTickRef.current % 3 === 0) {
            for (const obj of sceneRef.current.objects) {
              if (!obj.visible || obj.physics.isStatic || obj.id === draggedObjectRef.current) continue;
              const px = obj.physics.position.x;
              const py = obj.physics.position.y;
              if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
              const arr = trailsRef.current[obj.id] ?? (trailsRef.current[obj.id] = []);
              const last = arr[arr.length - 1];
              if (!last || Math.hypot(px - last.x, py - last.y) > 0.08) {
                arr.push({ x: px, y: py });
                if (arr.length > 90) arr.shift();
              }
            }
          }
        }

        if (now - lastHudSyncRef.current >= 120) {
          lastHudSyncRef.current = now;
          setForcesSnap({ ...forcesRef.current });
          setSimTime(timeRef.current);
          setUiScene(cloneScene(sceneRef.current));
          recordSample(timeRef.current);
        }
      }
      lastRafRef.current = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, viewMode, sphMode, recordSample]);

  // Light ~8 Hz HUD sync while in 3D Rapier mode
  useEffect(() => {
    if (viewMode !== "3d" || sphMode) return;
    const id = window.setInterval(() => {
      if (!playing) return;
      setForcesSnap({ ...forcesRef.current });
      setSimTime(timeRef.current);
      setUiScene(cloneScene(sceneRef.current));
      recordSample(timeRef.current);
    }, 125);
    return () => window.clearInterval(id);
  }, [viewMode, sphMode, playing, recordSample]);

  const syncUiNow = useCallback(() => {
    setUiScene(cloneScene(sceneRef.current));
    setForcesSnap({ ...forcesRef.current });
    setSimTime(timeRef.current);
  }, []);

  const loadSceneObject = useCallback(
    (scene: ExperimentScene) => {
      historyRef.current.clear();
      const fresh = cloneScene(scene);
      sceneRef.current = fresh;
      trailsRef.current = {};
      timeRef.current = 0;
      accumRef.current = 0;
      draggedObjectRef.current = null;
      setInitialEnergy(null);
      setSamples([]);
      setSphMode(false);
      setSceneId(fresh.id);
      setSceneVersion((v) => v + 1);
      setSelected(fresh.objects[0] ? { kind: "object", id: fresh.objects[0].id } : null);
      recomputeForces();
      syncUiNow();
      setPlaying(true);
    },
    [recomputeForces, syncUiNow]
  );

  const handleCreateBlank = useCallback(() => {
    const blank = createBlankScene(settingsRef.current.defaultGravity);
    loadSceneObject(blank);
    setMultiSelectedIds([]);
    flashShortcut("Created Blank Project");
  }, [loadSceneObject, flashShortcut]);

  const handleResetProject = useCallback(() => {
    clearWorkspaceDraft();
    const freshPreset = buildPresetScenes()[0];
    loadSceneObject(freshPreset);
    setMultiSelectedIds(freshPreset.objects[0] ? [freshPreset.objects[0].id] : []);
    flashShortcut("Project reset to default");
  }, [loadSceneObject, flashShortcut]);

  const loadPreset = (id: string) => {
    if (id === "__blank__") {
      handleCreateBlank();
      return;
    }
    if (id === "__sph__") {
      setSphMode(true);
      setPlaying(true);
      return;
    }
    const target = presets.find((p) => p.id === id);
    if (target) loadSceneObject(target);
  };

  const handleReset = useCallback(() => {
    if (sphMode) {
      sph2dRef.current.resetDamBreak();
      sph3dRef.current.resetDamBreak();
      timeRef.current = 0;
      setSimTime(0);
      return;
    }
    resetScenePositions(sceneRef.current);
    trailsRef.current = {};
    timeRef.current = 0;
    accumRef.current = 0;
    draggedObjectRef.current = null;
    setInitialEnergy(null);
    setSamples([]);
    setSceneVersion((v) => v + 1);
    recomputeForces();
    syncUiNow();
  }, [sphMode, recomputeForces, syncUiNow]);

  const handleStep = useCallback(() => {
    setPlaying(false);
    if (sphMode) {
      if (viewMode === "3d") sph3dRef.current.step(1 / 90);
      else sph2dRef.current.step(1 / 120);
      timeRef.current += 0.01;
      setSimTime(timeRef.current);
      return;
    }
    forcesRef.current = stepScenePhysics(sceneRef.current, 0.05, null);
    timeRef.current += 0.05;
    recordSample(timeRef.current);
    syncUiNow();
  }, [sphMode, viewMode, recordSample, syncUiNow]);

  const mutateScene = useCallback(
    (fn: (draft: ExperimentScene) => void, syncReact = true, recordUndo = true, bump3d = false) => {
      if (recordUndo) historyRef.current.push(cloneScene(sceneRef.current));
      fn(sceneRef.current);
      recomputeForces();
      if (bump3d) setSceneVersion((v) => v + 1);
      if (syncReact) setUiScene(cloneScene(sceneRef.current));
    },
    [recomputeForces]
  );

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.undo(cloneScene(sceneRef.current));
    if (!prev) return;
    sceneRef.current = prev;
    setSceneVersion((v) => v + 1);
    recomputeForces();
    syncUiNow();
  }, [recomputeForces, syncUiNow]);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.redo(cloneScene(sceneRef.current));
    if (!next) return;
    sceneRef.current = next;
    setSceneVersion((v) => v + 1);
    recomputeForces();
    syncUiNow();
  }, [recomputeForces, syncUiNow]);

  const selectSingle = useCallback((entity: SelectedEntity | null) => {
    setSelected(entity);
    setMultiSelectedIds(entity ? [entity.id] : []);
  }, []);

  const getActiveObjectIds = useCallback((): string[] => {
    const objIdSet = new Set(sceneRef.current.objects.map((o) => o.id));
    const fromMulti = multiSelectedIds.filter((id) => objIdSet.has(id));
    if (fromMulti.length > 0) return fromMulti;
    if (selected?.kind === "object" && objIdSet.has(selected.id)) return [selected.id];
    return [];
  }, [multiSelectedIds, selected]);

  const handleSelectAll = useCallback(() => {
    const objs = sceneRef.current.objects;
    if (objs.length === 0) {
      flashShortcut("No objects to select");
      return;
    }
    setMultiSelectedIds(objs.map((o) => o.id));
    setSelected({ kind: "object", id: objs[0].id });
    flashShortcut(`Selected ${objs.length} object${objs.length === 1 ? "" : "s"}`);
  }, [flashShortcut]);

  const handleCopy = useCallback((): boolean => {
    const objIds = getActiveObjectIds();
    if (objIds.length > 0) {
      const idSet = new Set(objIds);
      clipboardRef.current = {
        objects: sceneRef.current.objects
          .filter((o) => idSet.has(o.id))
          .map((o) => JSON.parse(JSON.stringify(o)) as PhysicalObject),
        constraints: sceneRef.current.constraints
          .filter((c) => idSet.has(c.targetObjectId))
          .map((c) => JSON.parse(JSON.stringify(c)) as ExperimentScene["constraints"][number]),
        environments: [],
        fields: [],
      };
      flashShortcut(`Copied ${objIds.length} object${objIds.length === 1 ? "" : "s"}`);
      return true;
    }
    if (selected?.kind === "environment") {
      const env = sceneRef.current.environments.find((e) => e.id === selected.id);
      if (env) {
        clipboardRef.current = {
          objects: [],
          constraints: [],
          environments: [JSON.parse(JSON.stringify(env)) as EnvironmentRegion],
          fields: [],
        };
        flashShortcut(`Copied ${env.name}`);
        return true;
      }
    }
    if (selected?.kind === "field") {
      const f = sceneRef.current.fields.find((x) => x.id === selected.id);
      if (f) {
        clipboardRef.current = {
          objects: [],
          constraints: [],
          environments: [],
          fields: [JSON.parse(JSON.stringify(f)) as PhysicalField],
        };
        flashShortcut(`Copied ${f.name}`);
        return true;
      }
    }
    flashShortcut("Nothing selected to copy");
    return false;
  }, [getActiveObjectIds, selected, flashShortcut]);

  const cloneBundleIntoScene = useCallback(
    (
      bundle: NonNullable<typeof clipboardRef.current>,
      labelPrefix: string
    ) => {
      const idMap = new Map<string, string>();
      const newObjIds: string[] = [];
      let nextSelection: SelectedEntity | null = null;
      mutateScene(
        (d) => {
          for (const src of bundle.objects) {
            const newId = nextId(src.geometry);
            idMap.set(src.id, newId);
            const copy = JSON.parse(JSON.stringify(src)) as PhysicalObject;
            copy.id = newId;
            copy.name = `${src.name} Copy`;
            copy.transform.position = {
              x: +(src.transform.position.x + 0.7).toFixed(2),
              y: +(src.transform.position.y + 0.35).toFixed(2),
              z: src.transform.position.z,
            };
            copy.physics.position = { ...copy.transform.position };
            d.objects.push(copy);
            newObjIds.push(newId);
            nextSelection ??= { kind: "object", id: newId };
          }
          for (const cst of bundle.constraints) {
            const mappedTarget = idMap.get(cst.targetObjectId);
            if (!mappedTarget) continue;
            d.constraints.push({
              ...cst,
              id: nextId("cst"),
              name: `${cst.name} Copy`,
              anchor: { x: cst.anchor.x + 0.7, y: cst.anchor.y + 0.35, z: cst.anchor.z },
              targetObjectId: mappedTarget,
            });
          }
          for (const src of bundle.environments) {
            const envCopy = JSON.parse(JSON.stringify(src)) as EnvironmentRegion;
            envCopy.id = nextId("env");
            envCopy.name = `${src.name} Copy`;
            envCopy.center = { ...src.center, x: src.center.x + 0.7, y: src.center.y + 0.35 };
            d.environments.push(envCopy);
            nextSelection ??= { kind: "environment", id: envCopy.id };
          }
          for (const src of bundle.fields) {
            const fCopy = JSON.parse(JSON.stringify(src)) as PhysicalField;
            fCopy.id = nextId("fld");
            fCopy.name = `${src.name} Copy`;
            d.fields.push(fCopy);
            nextSelection ??= { kind: "field", id: fCopy.id };
          }
        },
        true,
        true,
        true
      );
      if (newObjIds.length > 0) {
        setMultiSelectedIds(newObjIds);
        setSelected({ kind: "object", id: newObjIds[0] });
        flashShortcut(`${labelPrefix} ${newObjIds.length} object${newObjIds.length === 1 ? "" : "s"}`);
      } else if (nextSelection) {
        selectSingle(nextSelection);
        flashShortcut(`${labelPrefix} 1 item`);
      }
    },
    [mutateScene, selectSingle, flashShortcut]
  );

  const handlePaste = useCallback(() => {
    if (!clipboardRef.current) {
      flashShortcut("Clipboard is empty");
      return;
    }
    cloneBundleIntoScene(clipboardRef.current, "Pasted");
  }, [cloneBundleIntoScene, flashShortcut]);

  const handleDuplicate = useCallback(() => {
    const objIds = getActiveObjectIds();
    if (objIds.length > 0) {
      const idSet = new Set(objIds);
      cloneBundleIntoScene(
        {
          objects: sceneRef.current.objects.filter((o) => idSet.has(o.id)),
          constraints: sceneRef.current.constraints.filter((c) => idSet.has(c.targetObjectId)),
          environments: [],
          fields: [],
        },
        "Duplicated"
      );
      return;
    }
    if (selected?.kind === "environment") {
      const env = sceneRef.current.environments.find((e) => e.id === selected.id);
      if (env) {
        cloneBundleIntoScene({ objects: [], constraints: [], environments: [env], fields: [] }, "Duplicated");
        return;
      }
    }
    if (selected?.kind === "field") {
      const f = sceneRef.current.fields.find((x) => x.id === selected.id);
      if (f) {
        cloneBundleIntoScene({ objects: [], constraints: [], environments: [], fields: [f] }, "Duplicated");
        return;
      }
    }
    flashShortcut("Nothing selected to duplicate");
  }, [getActiveObjectIds, selected, cloneBundleIntoScene, flashShortcut]);

  const handleDeleteSelected = useCallback(() => {
    const objIds = getActiveObjectIds();
    if (objIds.length > 0) {
      const idSet = new Set(objIds);
      mutateScene(
        (d) => {
          d.objects = d.objects.filter((o) => !idSet.has(o.id));
          d.constraints = d.constraints.filter((c) => !idSet.has(c.targetObjectId));
          for (const id of objIds) delete trailsRef.current[id];
        },
        true,
        true,
        true
      );
      selectSingle(null);
      return;
    }
    if (!selected) return;
    mutateScene(
      (d) => {
        if (selected.kind === "environment") {
          d.environments = d.environments.filter((e) => e.id !== selected.id);
        } else if (selected.kind === "field") {
          d.fields = d.fields.filter((f) => f.id !== selected.id);
        }
      },
      true,
      true,
      true
    );
    selectSingle(null);
  }, [getActiveObjectIds, selected, mutateScene, selectSingle]);

  const handleCut = useCallback(() => {
    if (handleCopy()) {
      handleDeleteSelected();
      flashShortcut("Cut to clipboard");
    }
  }, [handleCopy, handleDeleteSelected, flashShortcut]);

  const handleMoveSelected = useCallback(
    (dx: number, dy: number, dz: number) => {
      const objIds = getActiveObjectIds();
      if (objIds.length > 0) {
        const idSet = new Set(objIds);
        mutateScene(
          (d) => {
            for (const o of d.objects) {
              if (!idSet.has(o.id)) continue;
              const nx = +(o.transform.position.x + dx).toFixed(2);
              const ny = +(o.transform.position.y + dy).toFixed(2);
              const nz = +(o.transform.position.z + dz).toFixed(2);
              o.transform.position = { x: nx, y: ny, z: nz };
              o.physics.position = { x: nx, y: ny, z: nz };
            }
          },
          true,
          false,
          true
        );
        const axis = dx !== 0 ? `${dx > 0 ? "+" : ""}${dx}m X` : dy !== 0 ? `${dy > 0 ? "+" : ""}${dy}m Y` : `${dz > 0 ? "+" : ""}${dz}m Z`;
        flashShortcut(`Move ${axis}`);
        return;
      }
      if (selected?.kind === "environment") {
        mutateScene(
          (d) => {
            const env = d.environments.find((e) => e.id === selected.id);
            if (env) {
              env.center = {
                x: +(env.center.x + dx).toFixed(2),
                y: +(env.center.y + dy).toFixed(2),
                z: +(env.center.z + dz).toFixed(2),
              };
            }
          },
          true,
          false,
          false
        );
        const axis = dx !== 0 ? `${dx > 0 ? "+" : ""}${dx}m X` : dy !== 0 ? `${dy > 0 ? "+" : ""}${dy}m Y` : `${dz > 0 ? "+" : ""}${dz}m Z`;
        flashShortcut(`Move Region ${axis}`);
      }
    },
    [getActiveObjectIds, selected, mutateScene, flashShortcut]
  );

  const handleScaleSelected = useCallback(
    (factor: number, overrideLock?: AxisLock) => {
      const lock = overrideLock ?? axisLock;
      const sxOn = lock === "all" || lock === "x" || lock === "xz" || lock === "xy";
      const syOn = lock === "all" || lock === "y" || lock === "yz" || lock === "xy";
      const szOn = lock === "all" || lock === "z" || lock === "yz" || lock === "xz";
      const objIds = getActiveObjectIds();
      if (objIds.length > 0) {
        const idSet = new Set(objIds);
        let latest = 1;
        mutateScene(
          (d) => {
            for (const o of d.objects) {
              if (!idSet.has(o.id)) continue;
              const nx = sxOn ? +Math.max(0.1, Math.min(25, o.transform.scale.x * factor)).toFixed(2) : o.transform.scale.x;
              const ny = syOn ? +Math.max(0.1, Math.min(25, o.transform.scale.y * factor)).toFixed(2) : o.transform.scale.y;
              const nz = szOn ? +Math.max(0.1, Math.min(25, o.transform.scale.z * factor)).toFixed(2) : o.transform.scale.z;
              o.transform.scale = { x: nx, y: ny, z: nz };
              latest = sxOn ? nx : syOn ? ny : nz;
            }
          },
          true,
          true,
          true
        );
        const tag = lock === "all" ? "" : ` (${lock.toUpperCase()})`;
        flashShortcut(`Scale${tag} ${latest.toFixed(2)}×`);
        return;
      }
      if (selected?.kind === "environment") {
        let latest = 1;
        mutateScene(
          (d) => {
            const env = d.environments.find((e) => e.id === selected.id);
            if (env) {
              env.size = {
                x: sxOn ? +Math.max(0.4, Math.min(50, env.size.x * factor)).toFixed(2) : env.size.x,
                y: syOn ? +Math.max(0.4, Math.min(50, env.size.y * factor)).toFixed(2) : env.size.y,
                z: szOn ? +Math.max(0.4, Math.min(50, env.size.z * factor)).toFixed(2) : env.size.z,
              };
              latest = sxOn ? env.size.x : syOn ? env.size.y : env.size.z;
            }
          },
          true,
          true,
          false
        );
        flashShortcut(`Region size ${latest.toFixed(1)}m`);
      }
    },
    [axisLock, getActiveObjectIds, selected, mutateScene, flashShortcut]
  );

  const handleDropToFloor = useCallback(() => {
    const objIds = getActiveObjectIds();
    if (objIds.length === 0) return;
    const idSet = new Set(objIds);
    mutateScene(
      (d) => {
        for (const o of d.objects) {
          if (!idSet.has(o.id)) continue;
          const halfH =
            ((o.asset?.boundingSize.y ?? o.dimensions.height) * 0.5) *
            Math.max(0.1, o.transform.scale.y);
          const ny = +(d.floorY + halfH).toFixed(3);
          o.transform.position = { ...o.transform.position, y: ny };
          o.physics.position = { ...o.physics.position, y: ny };
          o.physics.velocity = { x: 0, y: 0, z: 0 };
        }
      },
      true,
      true,
      true
    );
    flashShortcut("Dropped onto floor (End)");
  }, [getActiveObjectIds, mutateScene, flashShortcut]);

  const handleMirrorX = useCallback(() => {
    const objIds = getActiveObjectIds();
    if (objIds.length === 0) return;
    const idSet = new Set(objIds);
    mutateScene(
      (d) => {
        for (const o of d.objects) {
          if (!idSet.has(o.id)) continue;
          const nx = +(-o.transform.position.x).toFixed(2);
          o.transform.position = { ...o.transform.position, x: nx };
          o.physics.position = { ...o.physics.position, x: nx };
          o.transform.rotationDeg = {
            ...o.transform.rotationDeg,
            y: +(-o.transform.rotationDeg.y).toFixed(1),
            z: +(-o.transform.rotationDeg.z).toFixed(1),
          };
        }
      },
      true,
      true,
      true
    );
    flashShortcut("Mirrored across X=0 (Ctrl+M)");
  }, [getActiveObjectIds, mutateScene, flashShortcut]);

  const applyModalNumeric = useCallback(
    (numVal: number) => {
      if (!Number.isFinite(numVal)) return;
      const sxOn = axisLock === "all" || axisLock === "x" || axisLock === "xz" || axisLock === "xy";
      const syOn = axisLock === "all" || axisLock === "y" || axisLock === "yz" || axisLock === "xy";
      const szOn = axisLock === "all" || axisLock === "z" || axisLock === "yz" || axisLock === "xz";
      if (gizmoMode === "translate") {
        handleMoveSelected(
          sxOn && axisLock !== "all" ? numVal : 0,
          syOn && axisLock !== "all" ? numVal : 0,
          szOn && axisLock !== "all" ? numVal : 0
        );
      } else if (gizmoMode === "scale") {
        handleScaleSelected(Math.max(0.05, Math.abs(numVal)), axisLock);
      } else {
        const objIds = getActiveObjectIds();
        if (objIds.length > 0) {
          const idSet = new Set(objIds);
          mutateScene(
            (d) => {
              for (const o of d.objects) {
                if (!idSet.has(o.id)) continue;
                o.transform.rotationDeg = {
                  x: +(o.transform.rotationDeg.x + (axisLock === "x" ? numVal : 0)).toFixed(1),
                  y: +(o.transform.rotationDeg.y + (axisLock === "y" ? numVal : 0)).toFixed(1),
                  z: +(o.transform.rotationDeg.z + (axisLock === "z" || axisLock === "all" ? numVal : 0)).toFixed(1),
                };
              }
            },
            true,
            true,
            true
          );
          flashShortcut(`Rotated ${numVal}° (${axisLock.toUpperCase()})`);
        }
      }
    },
    [axisLock, gizmoMode, handleMoveSelected, handleScaleSelected, getActiveObjectIds, mutateScene, flashShortcut]
  );

  const handleHideSelected = useCallback(() => {
    const objIds = getActiveObjectIds();
    if (objIds.length > 0) {
      const idSet = new Set(objIds);
      mutateScene(
        (d) => {
          for (const o of d.objects) if (idSet.has(o.id)) o.visible = false;
        },
        true,
        true,
        true
      );
      flashShortcut(`Hidden ${objIds.length} object${objIds.length === 1 ? "" : "s"} (Alt+H to show)`);
      return;
    }
    if (selected?.kind === "environment") {
      mutateScene(
        (d) => {
          const env = d.environments.find((e) => e.id === selected.id);
          if (env) env.visible = false;
        },
        true,
        true,
        false
      );
      flashShortcut("Region hidden (Alt+H to show)");
    }
  }, [getActiveObjectIds, selected, mutateScene, flashShortcut]);

  const handleUnhideAll = useCallback(() => {
    mutateScene(
      (d) => {
        for (const o of d.objects) o.visible = true;
        for (const env of d.environments) env.visible = true;
        for (const f of d.fields) f.visible = true;
      },
      true,
      true,
      true
    );
    flashShortcut("Unhid all entities (Alt+H)");
  }, [mutateScene, flashShortcut]);

  const handleResetTransform = useCallback(
    (part: "position" | "rotation" | "scale") => {
      const objIds = getActiveObjectIds();
      if (objIds.length === 0) return;
      const idSet = new Set(objIds);
      mutateScene(
        (d) => {
          for (const o of d.objects) {
            if (!idSet.has(o.id)) continue;
            if (part === "position") {
              o.transform.position = { x: 0, y: 2.5, z: 0 };
              o.physics.position = { x: 0, y: 2.5, z: 0 };
            } else if (part === "rotation") {
              o.transform.rotationDeg = { x: 0, y: 0, z: 0 };
            } else {
              o.transform.scale = { x: 1, y: 1, z: 1 };
            }
          }
        },
        true,
        true,
        true
      );
      flashShortcut(`Reset ${part}`);
    },
    [getActiveObjectIds, mutateScene, flashShortcut]
  );

  // Capture-phase customizable keyboard shortcuts (synced with /settings)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const activeSettings = settingsRef.current;
      const binds = activeSettings.shortcuts ?? DEFAULT_SHORTCUT_BINDINGS;

      if (matchesShortcut(e, binds.closeModal) || e.key === "Escape") {
        if (modalNumeric) {
          setModalNumeric("");
          return;
        }
        if (axisLock !== "all" && !projectsOpen && !shortcutsOpen && !addMenuOpen && !importOpen) {
          setAxisLock("all");
          flashShortcut("Axis unlocked (XYZ)");
          return;
        }
        setProjectsOpen(false);
        setShortcutsOpen(false);
        setAddMenuOpen(false);
        setImportOpen(false);
        setLeftOpen(false);
        setRightOpen(false);
        setExprDrawerOpen(false);
        return;
      }
      if (!activeSettings.keyboardShortcutsEnabled) return;

      const typing = isTypingTarget(e.target);

      // Shortcuts allowed even while focused inside form fields
      if (matchesShortcut(e, binds.save)) {
        e.preventDefault();
        e.stopPropagation();
        setProjectsOpen(true);
        flashShortcut(`Projects (${binds.save})`);
        return;
      }
      if (matchesShortcut(e, binds.importAsset)) {
        e.preventDefault();
        e.stopPropagation();
        setImportOpen(true);
        return;
      }

      if (typing) return;

      // Blender modal numeric input when an axis is locked (e.g. G -> X -> 2 -> Enter)
      if (axisLock !== "all" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (/^[0-9-]$/.test(e.key) || (e.key === "." && !modalNumeric.includes("."))) {
          e.preventDefault();
          e.stopPropagation();
          setModalNumeric((prev) => `${prev}${e.key}`);
          return;
        }
        if (e.key === "Backspace" && modalNumeric.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setModalNumeric((prev) => prev.slice(0, -1));
          return;
        }
        if (e.key === "Enter" && modalNumeric.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const parsed = parseFloat(modalNumeric);
          setModalNumeric("");
          if (Number.isFinite(parsed)) applyModalNumeric(parsed);
          return;
        }
      }

      // Blender Shift+X / Shift+Y / Shift+Z planar locks (exclude X/Y/Z axis!)
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const lk = e.key.toLowerCase();
        if (lk === "x") {
          e.preventDefault();
          e.stopPropagation();
          setAxisLock((prev) => {
            const next = prev === "yz" ? "all" : "yz";
            flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Plane Lock: YZ (exclude X)");
            return next;
          });
          return;
        }
        if (lk === "y") {
          e.preventDefault();
          e.stopPropagation();
          setAxisLock((prev) => {
            const next = prev === "xz" ? "all" : "xz";
            flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Plane Lock: XZ (exclude Y)");
            return next;
          });
          return;
        }
        if (lk === "z") {
          e.preventDefault();
          e.stopPropagation();
          setAxisLock((prev) => {
            const next = prev === "xy" ? "all" : "xy";
            flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Plane Lock: XY (exclude Z)");
            return next;
          });
          return;
        }
      }

      // Blender-style Arrow keys respecting active axisLock (Shift = fine 0.1m, Alt+Up/Down = Z depth)
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown"
      ) {
        if (selected || multiSelectedIds.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const step = e.shiftKey ? 0.1 : 0.5;
          const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
          if (axisLock === "x") handleMoveSelected(dir * step, 0, 0);
          else if (axisLock === "y") handleMoveSelected(0, dir * step, 0);
          else if (axisLock === "z") handleMoveSelected(0, 0, dir * step);
          else if (e.key === "ArrowLeft") handleMoveSelected(-step, 0, 0);
          else if (e.key === "ArrowRight") handleMoveSelected(step, 0, 0);
          else if (e.key === "ArrowUp") {
            if (e.altKey && viewMode === "3d") handleMoveSelected(0, 0, -step);
            else handleMoveSelected(0, step, 0);
          } else {
            if (e.altKey && viewMode === "3d") handleMoveSelected(0, 0, step);
            else handleMoveSelected(0, -step, 0);
          }
        }
        return;
      }

      // Blender Alt+G / Alt+R / Alt+S reset transform
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === "g") {
          e.preventDefault();
          e.stopPropagation();
          handleResetTransform("position");
          return;
        }
        if (lower === "r") {
          e.preventDefault();
          e.stopPropagation();
          handleResetTransform("rotation");
          return;
        }
        if (lower === "s") {
          e.preventDefault();
          e.stopPropagation();
          handleResetTransform("scale");
          return;
        }
      }

      if (matchesShortcut(e, binds.selectAll)) {
        e.preventDefault();
        e.stopPropagation();
        handleSelectAll();
      } else if (matchesShortcut(e, binds.copy)) {
        e.preventDefault();
        e.stopPropagation();
        handleCopy();
      } else if (matchesShortcut(e, binds.cut)) {
        e.preventDefault();
        e.stopPropagation();
        handleCut();
      } else if (matchesShortcut(e, binds.paste)) {
        e.preventDefault();
        e.stopPropagation();
        handlePaste();
      } else if (matchesShortcut(e, binds.duplicate)) {
        e.preventDefault();
        e.stopPropagation();
        handleDuplicate();
      } else if (matchesShortcut(e, binds.addMenu)) {
        e.preventDefault();
        e.stopPropagation();
        setAddMenuOpen((v) => !v);
      } else if (matchesShortcut(e, binds.undo)) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
        flashShortcut(`Undo (${binds.undo})`);
      } else if (
        matchesShortcut(e, binds.redo) ||
        (binds.redo === DEFAULT_SHORTCUT_BINDINGS.redo && matchesShortcut(e, "Ctrl+Y"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        flashShortcut(`Redo (${binds.redo})`);
      } else if (matchesShortcut(e, binds.toggleShortcuts)) {
        e.preventDefault();
        e.stopPropagation();
        setShortcutsOpen((v) => !v);
      } else if (matchesShortcut(e, binds.playPause)) {
        e.preventDefault();
        e.stopPropagation();
        setPlaying((p) => {
          flashShortcut(`${p ? "Paused" : "Running"} (${binds.playPause})`);
          return !p;
        });
      } else if (matchesShortcut(e, binds.reset)) {
        e.preventDefault();
        e.stopPropagation();
        handleReset();
        flashShortcut(`Reset (${binds.reset})`);
      } else if (matchesShortcut(e, binds.step)) {
        e.preventDefault();
        e.stopPropagation();
        handleStep();
        flashShortcut(`Step +0.05s (${binds.step})`);
      } else if (matchesShortcut(e, binds.mode3d)) {
        e.preventDefault();
        e.stopPropagation();
        setViewMode("3d");
        flashShortcut(`3D Mode (${binds.mode3d})`);
      } else if (matchesShortcut(e, binds.mode2d)) {
        e.preventDefault();
        e.stopPropagation();
        setViewMode("2d");
        flashShortcut(`2D Mode (${binds.mode2d})`);
      } else if (matchesShortcut(e, binds.gizmoMove)) {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode("translate");
        flashShortcut(`Move Gizmo (${binds.gizmoMove})`);
      } else if (matchesShortcut(e, binds.gizmoRotate)) {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode("rotate");
        flashShortcut(`Rotate Gizmo (${binds.gizmoRotate})`);
      } else if (matchesShortcut(e, binds.gizmoScale)) {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode("scale");
        flashShortcut(`Scale Gizmo (${binds.gizmoScale})`);
      } else if (matchesShortcut(e, binds.axisX)) {
        e.preventDefault();
        e.stopPropagation();
        setModalNumeric("");
        setAxisLock((prev) => {
          const next = prev === "x" ? "all" : "x";
          flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Axis Lock: X (red)");
          return next;
        });
      } else if (matchesShortcut(e, binds.axisY)) {
        e.preventDefault();
        e.stopPropagation();
        setModalNumeric("");
        setAxisLock((prev) => {
          const next = prev === "y" ? "all" : "y";
          flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Axis Lock: Y (green)");
          return next;
        });
      } else if (matchesShortcut(e, binds.axisZ)) {
        e.preventDefault();
        e.stopPropagation();
        setModalNumeric("");
        setAxisLock((prev) => {
          const next = prev === "z" ? "all" : "z";
          flashShortcut(next === "all" ? "Axis unlocked (XYZ)" : "Axis Lock: Z (blue)");
          return next;
        });
      } else if (matchesShortcut(e, binds.toggleSpace)) {
        e.preventDefault();
        e.stopPropagation();
        setTransformSpace((prev) => {
          const next = prev === "world" ? "local" : "world";
          flashShortcut(`Space: ${next.toUpperCase()} (${binds.toggleSpace})`);
          return next;
        });
      } else if (matchesShortcut(e, binds.dropToFloor)) {
        e.preventDefault();
        e.stopPropagation();
        handleDropToFloor();
      } else if (matchesShortcut(e, binds.mirrorX)) {
        e.preventDefault();
        e.stopPropagation();
        handleMirrorX();
      } else if (matchesShortcut(e, binds.scaleUp)) {
        e.preventDefault();
        e.stopPropagation();
        handleScaleSelected(1.25);
      } else if (matchesShortcut(e, binds.scaleDown)) {
        e.preventDefault();
        e.stopPropagation();
        handleScaleSelected(0.8);
      } else if (matchesShortcut(e, binds.focusSelected)) {
        e.preventDefault();
        e.stopPropagation();
        setFocusSeq((s) => s + 1);
        flashShortcut(`Focus Camera (${binds.focusSelected})`);
      } else if (matchesShortcut(e, binds.hideSelected)) {
        e.preventDefault();
        e.stopPropagation();
        handleHideSelected();
      } else if (matchesShortcut(e, binds.unhideAll)) {
        e.preventDefault();
        e.stopPropagation();
        handleUnhideAll();
      } else if (
        (matchesShortcut(e, binds.deleteSelected) ||
          (binds.deleteSelected === DEFAULT_SHORTCUT_BINDINGS.deleteSelected &&
            matchesShortcut(e, "Backspace"))) &&
        selected
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleDeleteSelected();
        flashShortcut(`Deleted (${binds.deleteSelected})`);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    settings.keyboardShortcutsEnabled,
    settings.shortcuts,
    handleSelectAll,
    handleCopy,
    handleCut,
    handlePaste,
    handleDuplicate,
    handleMoveSelected,
    handleScaleSelected,
    handleHideSelected,
    handleUnhideAll,
    handleResetTransform,
    handleDropToFloor,
    handleMirrorX,
    applyModalNumeric,
    handleUndo,
    handleRedo,
    handleReset,
    handleStep,
    handleDeleteSelected,
    axisLock,
    modalNumeric,
    projectsOpen,
    shortcutsOpen,
    addMenuOpen,
    importOpen,
    selected,
    multiSelectedIds,
    viewMode,
    flashShortcut,
  ]);

  const handleAddObject = (geometry: string) => {
    const item = OBJECT_CATALOG.find((c) => c.geometry === geometry);
    if (!item) return;
    const offsetX = ((sceneRef.current.objects.length % 5) - 2) * 0.9;
    const offsetZ = viewMode === "3d" ? ((sceneRef.current.objects.length % 3) - 1) * 0.8 : 0;
    const newObj = createObjectFromCatalog(item, { x: offsetX, y: 4.8, z: offsetZ });
    mutateScene(
      (d) => {
        d.objects.push(newObj);
        if (geometry === "spring") {
          d.constraints.push({
            id: nextId("cst_spring"),
            name: `Spring (${newObj.name})`,
            visible: true,
            anchor: { x: offsetX, y: 6.4, z: offsetZ },
            targetObjectId: newObj.id,
            restLength: 1.6,
            stiffness: 16,
            damping: 0.5,
          });
        }
      },
      true,
      true,
      true
    );
    setSphMode(false);
    selectSingle({ kind: "object", id: newObj.id });
    setLeftOpen(false);
  };

  const handleAddEnvironment = (kind: EnvironmentRegion["kind"]) => {
    const env = createEnvironment(kind);
    mutateScene((d) => d.environments.push(env), true, true, true);
    setSphMode(false);
    selectSingle({ kind: "environment", id: env.id });
    setLeftOpen(false);
  };

  const handleAddField = (kind: PhysicalField["kind"]) => {
    if (kind === "custom") return;
    const field = createField(kind);
    mutateScene((d) => d.fields.push(field), true, true, true);
    setSphMode(false);
    selectSingle({ kind: "field", id: field.id });
    setLeftOpen(false);
  };

  const handleAssetReady = useCallback(
    (entry: LoadedAssetEntry) => {
      const ref = entry.assetRef;
      const baseMat = MATERIAL_PRESETS.Plastic;
      const est = estimateMassFromDensity(
        baseMat.density,
        ref.enclosedVolume,
        ref.boundingSize
      );
      const count = sceneRef.current.objects.filter((o) => Boolean(o.asset)).length;
      const spawnX = ((count % 4) - 1.5) * 1.6;
      const spawnY = Math.max(2.2, sceneRef.current.floorY + ref.boundingSize.y * 0.5 + 1.8);
      const id = nextId(`asset_${ref.format}`);
      const baseName = ref.fileName.replace(/\.[^.]+$/, "");

      const newObj: PhysicalObject = {
        id,
        name: baseName,
        category: "Custom",
        geometry: "custom_mesh",
        visible: true,
        locked: false,
        parentId: null,
        transform: {
          position: { x: +spawnX.toFixed(2), y: +spawnY.toFixed(2), z: 0 },
          rotationDeg: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
        dimensions: {
          width: Math.max(0.2, ref.boundingSize.x),
          height: Math.max(0.2, ref.boundingSize.y),
          depth: Math.max(0.2, ref.boundingSize.z),
          radius: Math.max(0.15, ref.boundingRadius),
        },
        material: {
          ...baseMat,
          overrideColor: false,
        },
        physics: {
          enabled: true,
          isStatic: false,
          bodyType: "dynamic",
          mass: est.massKg,
          autoMassFromDensity: true,
          massSource: est.source,
          charge: 0,
          temperature: 293.15,
          initialVelocity: { x: 0, y: 0, z: 0 },
          position: { x: +spawnX.toFixed(2), y: +spawnY.toFixed(2), z: 0 },
          velocity: { x: 0, y: 0, z: 0 },
          acceleration: { x: 0, y: 0, z: 0 },
          rotationDeg: { x: 0, y: 0, z: 0 },
          angularVelocityZ: 0,
          currentTemp: 293.15,
        },
        asset: ref,
        colliders: [entry.recommendedCollider],
        colliderWarning: entry.warning,
        notes: est.note,
        previewSimulated: true,
      };

      mutateScene(
        (d) => {
          d.objects.push(newObj);
          const lib = d.assetLibraryMeta ?? [];
          if (!lib.some((a) => a.assetId === ref.assetId)) {
            d.assetLibraryMeta = [...lib, ref];
          }
        },
        true,
        true,
        true
      );
      setSphMode(false);
      setViewMode("3d");
      selectSingle({ kind: "object", id });
      setFocusSeq((s) => s + 1);
      flashShortcut(`Imported ${ref.fileName} (${ref.triangleCount.toLocaleString()} tris)`);
    },
    [mutateScene, selectSingle, flashShortcut]
  );

  const handleViewportDropFiles = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      const primary = files.find((f) => /\.(glb|gltf|obj|stl|fbx|ply)$/i.test(f.name));
      if (!primary) {
        setImportOpen(true);
        return;
      }
      try {
        flashShortcut(`Importing ${primary.name}…`);
        const entry = await importAssetFile(primary, { companionFiles: files });
        handleAssetReady(entry);
      } catch (err) {
        flashShortcut(err instanceof Error ? err.message : "Import failed");
      }
    },
    [handleAssetReady, flashShortcut]
  );

  const handlePhysicsAction = useCallback(
    (action: LivePhysicsAction) => {
      rapierCmdRef.current?.execute(action);
      if (action.type === "impulse") flashShortcut("Applied Impulse");
      else if (action.type === "torque") flashShortcut("Applied Torque Impulse");
      else if (action.type === "wake") flashShortcut("Body Woken");
      else if (action.type === "reset_vel") flashShortcut("Velocity Zeroed");
    },
    [flashShortcut]
  );

  const addMenuItems: AddMenuItem[] = [
    {
      id: "import_3d_modal",
      group: "3D Assets",
      label: "Import 3D Model…",
      description: "Load GLB, GLTF, OBJ, STL, FBX, or PLY (Ctrl+I)",
      icon: <Upload className="w-4 h-4 text-[var(--accent)]" />,
      onAdd: () => setImportOpen(true),
    },
    ...OBJECT_CATALOG.map((item) => ({
      id: `obj_${item.geometry}`,
      group: item.category,
      label: item.label,
      description: item.description,
      icon: <ShapeIcon id={item.geometry} className="w-4 h-4 text-[var(--accent)]" />,
      onAdd: () => handleAddObject(item.geometry),
    })),
    ...ENVIRONMENT_CATALOG.map((env) => ({
      id: `env_${env.kind}`,
      group: "Environments",
      label: env.label,
      description: env.description,
      color: env.color,
      icon: <ShapeIcon id={env.kind} className="w-4 h-4" />,
      onAdd: () => handleAddEnvironment(env.kind),
    })),
    ...FIELD_CATALOG.map((f) => ({
      id: `fld_${f.kind}`,
      group: "Physical Fields",
      label: f.label,
      description: f.description,
      color: f.color,
      icon: <ShapeIcon id={f.kind} className="w-4 h-4" />,
      onAdd: () => handleAddField(f.kind),
    })),
  ];

  const selectedObj: PhysicalObject | undefined =
    selected?.kind === "object"
      ? uiScene.objects.find((o) => o.id === selected.id)
      : uiScene.objects.find((o) => !o.physics.isStatic) ?? uiScene.objects[0];

  const selectedForce = selectedObj ? forcesSnap[selectedObj.id] : undefined;
  const totalKE = Object.values(forcesSnap).reduce((acc, f) => acc + f.kineticEnergy, 0);
  const totalPE = Object.values(forcesSnap).reduce((acc, f) => acc + f.potentialEnergy, 0);
  const hasDissipation = uiScene.environments.some(
    (e) => e.visible && e.properties.dragEnabled && e.kind !== "vacuum"
  );
  const conservation = computeConservationReport(
    uiScene.objects.map((o) => ({
      mass: o.physics.mass,
      position: o.physics.position,
      velocity: o.physics.velocity,
      charge: o.physics.charge,
      potentialEnergy: forcesSnap[o.id]?.potentialEnergy ?? 0,
      isStatic: o.physics.isStatic,
    })),
    simTime,
    initialEnergy,
    hasDissipation
  );

  const objCategories: ObjectCategory[] = [
    "Basic Geometry",
    "Mechanical",
    "Fluid Objects",
    "Optical Objects",
    "Electrical Objects",
    "Custom",
  ];

  const cssVars = {
    "--left-w": `${panelSizes.leftWidth}px`,
    "--right-w": `${panelSizes.rightWidth}px`,
    "--bottom-h": `${panelSizes.bottomHeight}px`,
  } as React.CSSProperties;

  return (
    <div style={cssVars} className="flex flex-col h-[100dvh] w-screen overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* Row 1: Clean Non-Overlapping Top Bar */}
      <header className="h-12 shrink-0 px-2 sm:px-3.5 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)] z-30">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={() => {
              setRightOpen(false);
              setLeftOpen((v) => !v);
            }}
            className="lg:hidden shrink-0"
            aria-label="Toggle shapes and outliner"
          >
            <MenuIcon />
          </Button>

          <Link href="/" className="flex items-center gap-1.5 shrink-0">
            <div className="w-7 h-7 rounded-lg overflow-hidden bg-white border border-[var(--border)] shrink-0">
              <Image src="/logo.png" alt="Physiqute logo" width={28} height={28} className="w-full h-full object-contain" priority />
            </div>
            <span className="hidden sm:inline font-bold tracking-tight text-sm">
              Physiqute
            </span>
          </Link>

          {/* 3D / 2D Mode Switcher */}
          <div className="flex items-center p-0.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("3d")}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                viewMode === "3d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode("2d")}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                viewMode === "2d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              2D
            </button>
          </div>

          {/* Desktop Preset Picker */}
          <select
            value={sphMode ? "__sph__" : sceneId.startsWith("blank_") ? "__blank__" : sceneId}
            onChange={(e) => loadPreset(e.target.value)}
            aria-label="Select preset experiment"
            className="hidden md:block max-w-[230px] text-xs px-2.5 h-8 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)] cursor-pointer"
          >
            <option value="__blank__">+ Blank Project</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value="__sph__">
              SPH Fluid Dam-Break ({viewMode === "3d" ? "3D · 420" : "2D · 360"})
            </option>
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden md:flex items-center gap-1 mr-0.5">
            <Button variant="secondary" size="icon-sm" onClick={handleUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="icon-sm" onClick={handleRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="icon-sm" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              <Keyboard className="w-3.5 h-3.5" />
            </Button>
          </div>
          <Link
            href="/graphing"
            className="hidden md:inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 text-[11px] font-semibold"
          >
            <LineChart className="w-3.5 h-3.5" />
            Graphing
          </Link>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setImportOpen(true)}
            className="hidden md:inline-flex border-[var(--accent)]/40 text-[var(--accent)]"
            title="Import 3D Asset (Ctrl+I)"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setProjectsOpen(true)}
            className="hidden md:inline-flex"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Projects
          </Button>
          <Link
            href="/settings"
            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:border-[var(--accent)]/60"
            title="App settings"
            aria-label="App settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </Link>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={toggleDarkMode}
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </Button>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen((v) => !v);
            }}
            className="lg:hidden"
            aria-label="Toggle inspector"
          >
            <SlidersIcon />
          </Button>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

      {/* Mobile Row 2: Dedicated non-colliding Preset + Projects + Graphing sub-bar */}
      <div className="md:hidden shrink-0 px-2 py-1.5 bg-[var(--panel)] border-b border-[var(--border)] flex items-center gap-1.5 z-20">
        <select
          value={sphMode ? "__sph__" : sceneId.startsWith("blank_") ? "__blank__" : sceneId}
          onChange={(e) => loadPreset(e.target.value)}
          aria-label="Select preset experiment"
          className="flex-1 min-w-0 h-8 text-xs px-2 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)]"
        >
          <option value="__blank__">+ Blank Project</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="__sph__">
            SPH Dam-Break ({viewMode === "3d" ? "3D · 420" : "2D · 360"})
          </option>
        </select>
        <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)} className="shrink-0 h-8 px-2 text-[var(--accent)] border-[var(--accent)]/40" aria-label="Import 3D model">
          <Upload className="w-3.5 h-3.5" />
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setProjectsOpen(true)} className="shrink-0 h-8 px-2.5">
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden xs:inline">Projects</span>
        </Button>
        <Link
          href="/graphing"
          className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold shrink-0 gap-1"
          aria-label="Open Graphing Studio"
        >
          <LineChart className="w-3.5 h-3.5" />
          <span>Graph</span>
        </Link>
      </div>

      {/* Workspace */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {(leftOpen || rightOpen) && (
          <div
            className="lg:hidden fixed inset-0 bg-black/50 z-20"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
          />
        )}

        {/* LEFT PANEL */}
        <aside
          className={`${
            leftOpen ? "translate-x-0" : "-translate-x-full"
          } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 left-0 z-30 w-64 lg:w-[var(--left-w)] shrink-0 bg-[var(--panel)] border-r border-[var(--border)] flex flex-col pt-12 lg:pt-0`}
        >
          <div className="grid grid-cols-2 border-b border-[var(--border)] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLeftTab("add")}
              className={`py-2.5 cursor-pointer border-b-2 ${
                leftTab === "add" ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-[var(--fg-muted)]"
              }`}
            >
              + Add
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("outliner")}
              className={`py-2.5 cursor-pointer border-b-2 tabular-nums ${
                leftTab === "outliner" ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-[var(--fg-muted)]"
              }`}
            >
              Scene ({uiScene.objects.length + uiScene.environments.length + uiScene.fields.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {leftTab === "add" ? (
              <>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 px-1 mb-1.5">
                    Environments
                  </div>
                  {ENVIRONMENT_CATALOG.map((env) => (
                    <button
                      key={env.kind}
                      type="button"
                      onClick={() => handleAddEnvironment(env.kind)}
                      className="w-full text-left px-2 py-1.5 rounded-md border border-transparent hover:border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-start gap-2 cursor-pointer"
                    >
                      <span className="mt-0.5 shrink-0" style={{ color: env.color }}>
                        <ShapeIcon id={env.kind} className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 leading-tight">
                        <span className="block text-xs font-semibold">{env.label}</span>
                        <span className="block text-[10px] text-[var(--fg-muted)]">{env.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-400 px-1 mb-1.5">
                    Physical Fields
                  </div>
                  {FIELD_CATALOG.map((f) => (
                    <button
                      key={f.kind}
                      type="button"
                      onClick={() => handleAddField(f.kind)}
                      className="w-full text-left px-2 py-1.5 rounded-md border border-transparent hover:border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-start gap-2 cursor-pointer"
                    >
                      <span className="mt-0.5 shrink-0" style={{ color: f.color }}>
                        <ShapeIcon id={f.kind} className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 leading-tight">
                        <span className="block text-xs font-semibold">{f.label}</span>
                        <span className="block text-[10px] text-[var(--fg-muted)]">{f.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
                {objCategories.map((cat) => (
                  <div key={cat}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] px-1 mb-1.5">
                      {cat}
                    </div>
                    {OBJECT_CATALOG.filter((o) => o.category === cat).map((item) => (
                      <button
                        key={item.geometry}
                        type="button"
                        onClick={() => handleAddObject(item.geometry)}
                        className="w-full text-left px-2 py-1.5 rounded-md border border-transparent hover:border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-start gap-2 cursor-pointer"
                      >
                        <span className="mt-0.5 shrink-0 text-[var(--fg-muted)]">
                          <ShapeIcon id={item.geometry} className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="block text-xs font-semibold">{item.label}</span>
                          <span className="block text-[10px] text-[var(--fg-muted)]">{item.description}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={outlinerQuery}
                    onChange={(e) => setOutlinerQuery(e.target.value)}
                    placeholder="Search scene…"
                    className="w-full h-7 pl-7 pr-2 rounded border border-[var(--border)] bg-[var(--bg)] text-[11px] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <Button variant="secondary" size="sm" onClick={() => setAddMenuOpen(true)} className="h-7 px-2" title="Add Menu (Shift+A)">
                    <Plus className="w-3 h-3" /> Add
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)} className="h-7 px-2" title="Import 3D Asset (Ctrl+I)">
                    <Upload className="w-3 h-3" />
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleSelectAll} className="h-7 px-2" title="Select All (Ctrl+A)">
                    All
                  </Button>
                  <Button variant="secondary" size="icon-sm" onClick={handleDuplicate} title="Duplicate (Shift+D)" aria-label="Duplicate selected">
                    <CopyPlus className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="secondary" size="icon-sm" onClick={handleCopy} title="Copy (Ctrl+C)" aria-label="Copy selected">
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="secondary" size="icon-sm" onClick={handleCut} title="Cut (Ctrl+X)" aria-label="Cut selected">
                    <Scissors className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="secondary" size="icon-sm" onClick={handlePaste} title="Paste (Ctrl+V)" aria-label="Paste">
                    <ClipboardPaste className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] px-1 mb-1">
                    Objects ({uiScene.objects.length}){multiSelectedIds.length > 1 ? ` · ${multiSelectedIds.length} sel` : ""}
                  </div>
                  {uiScene.objects
                    .filter((o) => !outlinerQuery.trim() || o.name.toLowerCase().includes(outlinerQuery.trim().toLowerCase()) || o.geometry.toLowerCase().includes(outlinerQuery.trim().toLowerCase()))
                    .map((o) => {
                    const active = multiSelectedIds.includes(o.id) || (selected?.kind === "object" && selected.id === o.id);
                    return (
                      <div
                        key={o.id}
                        onClick={(e) => {
                          if (e.shiftKey) {
                            setMultiSelectedIds((prev) =>
                              prev.includes(o.id) ? prev.filter((id) => id !== o.id) : [...prev, o.id]
                            );
                            setSelected({ kind: "object", id: o.id });
                          } else {
                            selectSingle({ kind: "object", id: o.id });
                          }
                        }}
                        className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded cursor-pointer ${o.parentId ? "ml-3 border-l border-[var(--border)]" : ""} ${
                          active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "hover:bg-[var(--panel-alt)]"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate min-w-0">
                          <ShapeIcon id={o.geometry} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{o.name}</span>
                          {o.asset && (
                            <span className="text-[9px] font-mono uppercase px-1 rounded bg-[var(--panel)] border border-[var(--border)] text-[var(--fg-muted)] shrink-0">
                              {o.asset.format}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              mutateScene((d) => {
                                const t = d.objects.find((x) => x.id === o.id);
                                if (t) t.locked = !t.locked;
                              }, true, true, false);
                            }}
                            className={`p-0.5 ${o.locked ? "text-amber-400" : "opacity-50 hover:opacity-100"}`}
                            title={o.locked ? "Unlock object" : "Lock object"}
                          >
                            {o.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              mutateScene((d) => {
                                const t = d.objects.find((x) => x.id === o.id);
                                if (t) t.visible = !t.visible;
                              }, true, true, true);
                            }}
                            className="p-0.5 opacity-70 hover:opacity-100"
                          >
                            <EyeIcon off={!o.visible} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              mutateScene((d) => {
                                d.objects = d.objects.filter((x) => x.id !== o.id);
                                d.constraints = d.constraints.filter((c) => c.targetObjectId !== o.id);
                              }, true, true, true);
                              if (active) setSelected(null);
                            }}
                            className="p-0.5 text-red-400 opacity-60 hover:opacity-100"
                          >
                            <TrashIcon />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 px-1 mb-1">
                    Environments ({uiScene.environments.length})
                  </div>
                  {uiScene.environments.map((env) => (
                    <div
                      key={env.id}
                      onClick={() => setSelected({ kind: "environment", id: env.id })}
                      className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded cursor-pointer ${
                        selected?.kind === "environment" && selected.id === env.id
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "hover:bg-[var(--panel-alt)]"
                      }`}
                    >
                      <span className="truncate">{env.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          mutateScene((d) => {
                            const t = d.environments.find((x) => x.id === env.id);
                            if (t) t.visible = !t.visible;
                          }, true, true, true);
                        }}
                        className="p-0.5 opacity-70 hover:opacity-100"
                      >
                        <EyeIcon off={!env.visible} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Mobile Drawer Quick Navigation Links */}
          <div className="lg:hidden shrink-0 p-2.5 border-t border-[var(--border)] bg-[var(--panel-alt)]/50 grid grid-cols-2 gap-1.5">
            <Link
              href="/graphing"
              onClick={() => setLeftOpen(false)}
              className="flex items-center justify-center gap-1.5 h-8 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold"
            >
              <LineChart className="w-3.5 h-3.5" /> Graphing
            </Link>
            <Link
              href="/settings"
              onClick={() => setLeftOpen(false)}
              className="flex items-center justify-center gap-1.5 h-8 rounded-md border border-[var(--border)] bg-[var(--panel)] text-[var(--fg)] text-[11px] font-medium"
            >
              <Settings className="w-3.5 h-3.5" /> Settings
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLeftOpen(false);
                setShortcutsOpen(true);
              }}
            >
              <Keyboard className="w-3.5 h-3.5" /> Shortcuts
            </Button>
            <Button variant="secondary" size="sm" onClick={toggleDarkMode}>
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {darkMode ? "Light" : "Dark"}
            </Button>
          </div>
        </aside>
        <ResizeHandle direction="horizontal" onResize={handleResizeLeft} className="hidden lg:block" />

        {/* CENTER + RIGHT + BOTTOM */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <main className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
              {/* Docked Single-Line Overlays Bar for 2D Mode (3D Mode renders its own unified docked toolbar) */}
              {viewMode === "2d" && (
                <div className="shrink-0 px-2 py-1.5 bg-[var(--panel)]/95 border-b border-[var(--border)] flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      ["grid", "Grid"],
                      ["regions", "Regions"],
                      ["fields", "Fields"],
                      ["vectors", "Vectors"],
                      ["trails", "Trails"],
                      ["labels", "Labels"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleOverlay(key)}
                      className={`px-2 py-1 rounded text-[10.5px] font-medium border cursor-pointer whitespace-nowrap shrink-0 ${
                        overlays[key]
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--accent)]"
                          : "bg-[var(--panel-alt)] border-[var(--border)] text-[var(--fg-muted)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 min-h-0">
                <ErrorBoundary onReset={handleReset}>
                  {viewMode === "3d" ? (
                    <Viewport3D
                      uiScene={uiScene}
                      sceneRef={sceneRef}
                      forcesRef={forcesRef}
                      timeRef={timeRef}
                      sceneVersion={sceneVersion}
                      selected={selected}
                      overlays={overlays}
                      playing={playing}
                      speed={speed}
                      darkMode={darkMode}
                      sph3dActive={sphMode}
                      sph3dCount={420}
                      sph3dRef={sph3dRef}
                      gizmoMode={gizmoMode}
                      axisLock={axisLock}
                      transformSpace={transformSpace}
                      modalNumeric={modalNumeric}
                      focusSeq={focusSeq}
                      rapierCmdRef={rapierCmdRef}
                      onGizmoModeChange={setGizmoMode}
                      onAxisLockChange={(lock) => {
                        setModalNumeric("");
                        setAxisLock(lock);
                      }}
                      onTransformSpaceChange={setTransformSpace}
                      onDropToFloor={handleDropToFloor}
                      onToggleOverlay={toggleOverlay}
                      onOpenImport={() => setImportOpen(true)}
                      onDropFiles={(files) => void handleViewportDropFiles(files)}
                      onSelect={selectSingle}
                      onTransformCommit={(id, kind, tr) =>
                        mutateScene((d) => {
                          if (kind === "object") {
                            const o = d.objects.find((x) => x.id === id);
                            if (o) {
                              o.transform.position = { ...tr.position };
                              o.physics.position = { ...tr.position };
                              if (tr.rotationDeg) o.transform.rotationDeg = { ...tr.rotationDeg };
                              if (tr.scale) o.transform.scale = { ...tr.scale };
                            }
                          } else {
                            const env = d.environments.find((x) => x.id === id);
                            if (env) {
                              env.center = { ...tr.position };
                              if (tr.scale) env.size = { ...tr.scale };
                            }
                          }
                        }, true, true, true)
                      }
                    />
                  ) : sphMode ? (
                    <SphViewport sphRef={sph2dRef} playing={playing} darkMode={darkMode} />
                  ) : (
                    <Viewport2D
                      sceneRef={sceneRef}
                      forcesRef={forcesRef}
                      trailsRef={trailsRef}
                      timeRef={timeRef}
                      selected={selected}
                      overlays={overlays}
                      darkMode={darkMode}
                      onSelect={setSelected}
                      onDragObjectChange={(id) => {
                        draggedObjectRef.current = id;
                      }}
                      onMoveObject={(id, x, y) =>
                        mutateScene((d) => {
                          const o = d.objects.find((obj) => obj.id === id);
                          if (!o) return;
                          o.transform.position.x = x;
                          o.transform.position.y = y;
                          o.physics.position.x = x;
                          o.physics.position.y = y;
                          o.physics.velocity = { ...o.physics.initialVelocity };
                        }, false, false, false)
                      }
                      onMoveEnvironment={(id, x, y) =>
                        mutateScene((d) => {
                          const env = d.environments.find((r) => r.id === id);
                          if (!env) return;
                          env.center.x = x;
                          env.center.y = y;
                        }, false, false, false)
                      }
                      onMoveAnchor={(cid, x, y) =>
                        mutateScene((d) => {
                          const c = d.constraints.find((k) => k.id === cid);
                          if (!c) return;
                          c.anchor.x = x;
                          c.anchor.y = y;
                        }, false, false, false)
                      }
                    />
                  )}
                </ErrorBoundary>
              </div>

              {/* Single-Row Responsive Timeline / Playback Controls */}
              <div className="shrink-0 px-2.5 sm:px-3 py-1.5 bg-[var(--panel)] border-t border-[var(--border)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => setPlaying((p) => !p)}
                    className="h-8 px-2.5 sm:px-3"
                  >
                    {playing ? <PauseIcon /> : <PlayIcon />}
                    <span className="hidden xs:inline">{playing ? "Pause" : "Run"}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon-sm"
                    onClick={handleStep}
                    className="h-8 w-8"
                    title="Step forward (.)"
                    aria-label="Step forward"
                  >
                    <StepIcon />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleReset}
                    className="h-8 px-2 sm:px-2.5"
                    title="Reset (R)"
                    aria-label="Reset"
                  >
                    <ResetIcon />
                    <span className="hidden sm:inline">Reset</span>
                  </Button>
                </div>

                <div className="font-mono tabular-nums text-[11px] text-[var(--fg-muted)] truncate text-center">
                  t=<span className="text-[var(--fg)] font-semibold">{simTime.toFixed(2)}s</span>
                  <span className="hidden sm:inline">
                    {" "}· {sphMode ? `${viewMode === "3d" ? 420 : 360} pts` : `E=${(totalKE + totalPE).toFixed(1)}J`}
                  </span>
                </div>

                {/* Mobile compact speed select */}
                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  aria-label="Simulation speed"
                  className="sm:hidden h-8 px-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] font-mono text-[var(--fg)] shrink-0"
                >
                  {[0.25, 0.5, 1, 2].map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}×
                    </option>
                  ))}
                </select>

                {/* Desktop segmented speed buttons */}
                <div className="hidden sm:flex items-center gap-0.5 bg-[var(--panel-alt)] border border-[var(--border)] rounded-md p-0.5 shrink-0">
                  {[0.25, 0.5, 1, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`px-1.5 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                        speed === sp ? "bg-[var(--accent)] text-slate-950 font-bold" : "text-[var(--fg-muted)]"
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>
            </main>

            <ResizeHandle direction="horizontal" onResize={handleResizeRight} className="hidden lg:block" />
            {/* RIGHT: Inspector */}
            <aside
              className={`${
                rightOpen ? "translate-x-0" : "translate-x-full"
              } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 right-0 z-30 w-72 lg:w-[var(--right-w)] shrink-0 bg-[var(--panel)] border-l border-[var(--border)] flex flex-col overflow-y-auto pt-12 lg:pt-0`}
            >
              <div className="px-3 py-2.5 border-b border-[var(--border)]">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Properties Inspector
                </h2>
              </div>
              <InspectorPanel
                scene={uiScene}
                selected={selected}
                onUpdateObject={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.objects.findIndex((o) => o.id === id);
                    if (idx !== -1) d.objects[idx] = patch(d.objects[idx]);
                  }, true, true, viewMode === "3d")
                }
                onUpdateEnvironment={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.environments.findIndex((e) => e.id === id);
                    if (idx !== -1) d.environments[idx] = patch(d.environments[idx]);
                  }, true, true, false)
                }
                onUpdateField={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.fields.findIndex((f) => f.id === id);
                    if (idx !== -1) d.fields[idx] = patch(d.fields[idx]);
                  }, true, true, false)
                }
                onPhysicsAction={handlePhysicsAction}
                onOpenImport={() => setImportOpen(true)}
                onSelectEntity={selectSingle}
                onDeleteSelected={handleDeleteSelected}
              />
            </aside>
          </div>

          <ResizeHandle direction="vertical" onResize={handleResizeBottom} className="hidden md:block" />
          {/* BOTTOM: Collapsible on mobile, resizable on desktop */}
          <section
            className={`${
              exprDrawerOpen ? "h-[46dvh]" : "h-10"
            } md:h-[var(--bottom-h)] shrink-0 bg-[var(--panel)] border-t border-[var(--border)] flex flex-col overflow-hidden transition-[height] duration-150 md:transition-none`}
          >
            {/* Mobile Collapsible Drawer Header */}
            <button
              type="button"
              onClick={() => setExprDrawerOpen((v) => !v)}
              className="md:hidden h-10 shrink-0 px-3 flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer bg-[var(--panel)]"
            >
              <span className="truncate">
                Equations &amp; Analysis
                {selectedObj ? (
                  <span className="ml-1.5 font-mono font-normal text-[var(--fg-muted)]">· {selectedObj.name}</span>
                ) : null}
              </span>
              {exprDrawerOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronUp className="w-4 h-4 shrink-0" />}
            </button>

            <div
              className={`${
                exprDrawerOpen ? "flex" : "hidden"
              } md:flex flex-col flex-1 min-h-0 overflow-hidden border-t border-[var(--border)] md:border-t-0`}
            >
            <div className="shrink-0 px-2.5 sm:px-3 py-1.5 border-b border-[var(--border)] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    ["equations", "Equations (KaTeX)"],
                    ["graphs", "Live Graphs & CSV"],
                    ["forces", "Forces"],
                    ["interactions", "Regions & Fields"],
                    ["conservation", "Conservation"],
                    ["values", "Telemetry"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setExprTab(id)}
                    className={`px-2 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
                      exprTab === id ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--fg-muted)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {selectedObj && (
                <span className="hidden md:inline text-[11px] font-mono text-[var(--fg-muted)] shrink-0">
                  Target: <strong className="text-[var(--fg)]">{selectedObj.name}</strong>
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 text-xs">
              {!selectedObj || !selectedForce ? (
                <p className="text-[var(--fg-muted)]">Select an object to inspect equations, graphs, and conservation metrics.</p>
              ) : exprTab === "equations" ? (
                <EquationPanel obj={selectedObj} force={selectedForce} />
              ) : exprTab === "graphs" ? (
                <TelemetryGraphs samples={samples} objectName={selectedObj.name} />
              ) : exprTab === "forces" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono tabular-nums">
                  {[
                    { k: "Gravity Fg", v: selectedForce.gravity, color: "text-red-400" },
                    { k: "Drag Fd", v: selectedForce.drag, color: "text-cyan-400" },
                    { k: "Buoyancy Fb", v: selectedForce.buoyancy, color: "text-emerald-400" },
                    { k: "E + B Fields", v: { x: selectedForce.electric.x + selectedForce.magnetic.x, y: selectedForce.electric.y + selectedForce.magnetic.y, z: 0 }, color: "text-purple-400" },
                    { k: "Spring / Contact", v: { x: selectedForce.spring.x + selectedForce.normal.x + selectedForce.friction.x, y: selectedForce.spring.y + selectedForce.normal.y + selectedForce.friction.y, z: 0 }, color: "text-amber-400" },
                    { k: "Net ΣF", v: selectedForce.net, color: "text-[var(--fg)]" },
                  ].map((item) => (
                    <div key={item.k} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">{item.k}</div>
                      <div className={`font-semibold mt-0.5 ${item.color}`}>|{vecMag(item.v).toFixed(2)}| N</div>
                    </div>
                  ))}
                </div>
              ) : exprTab === "interactions" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                    <div className="text-[10px] font-bold uppercase text-cyan-400 mb-1">Active Regions</div>
                    <div className="font-mono text-[11px]">
                      {selectedForce.activeEnvironments.join(", ") || "None (empty vacuum)"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                    <div className="text-[10px] font-bold uppercase text-purple-400 mb-1">Active Fields</div>
                    <div className="font-mono text-[11px]">
                      {selectedForce.activeFields.join(", ") || "None"}
                    </div>
                  </div>
                </div>
              ) : exprTab === "conservation" ? (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono tabular-nums">
                    <div className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">Momentum Σp</div>
                      <div className="text-cyan-400 font-semibold">
                        ({conservation.totalMomentum.x.toFixed(2)}, {conservation.totalMomentum.y.toFixed(2)})
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">Angular Lz</div>
                      <div className="text-purple-400 font-semibold">{conservation.angularMomentumZ.toFixed(2)}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">Mass Σm</div>
                      <div className="text-emerald-400 font-semibold">{conservation.totalMass.toFixed(2)} kg</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">Charge Σq</div>
                      <div className="text-amber-400 font-semibold">{conservation.netCharge.toFixed(2)} C</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">Total E</div>
                      <div className="font-semibold">{conservation.totalEnergy.toFixed(2)} J</div>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--fg-muted)]">{conservation.assumptionsNote}</div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 font-mono tabular-nums">
                  {[
                    { k: "Pos (m)", v: `${selectedObj.physics.position.x.toFixed(2)}, ${selectedObj.physics.position.y.toFixed(2)}, ${selectedObj.physics.position.z.toFixed(2)}` },
                    { k: "Speed", v: `${vecMag(selectedObj.physics.velocity).toFixed(2)} m/s` },
                    { k: "Accel", v: `${vecMag(selectedObj.physics.acceleration).toFixed(2)} m/s²` },
                    { k: "Temp", v: `${selectedObj.physics.currentTemp.toFixed(1)} K` },
                    { k: "KE", v: `${selectedForce.kineticEnergy.toFixed(2)} J` },
                    { k: "PE", v: `${selectedForce.potentialEnergy.toFixed(2)} J` },
                    { k: "Samples", v: `${samples.length}` },
                  ].map((m) => (
                    <div key={m.k} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">{m.k}</div>
                      <div className="font-semibold truncate">{m.v}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </div>
          </section>
        </div>
      </div>

      {projectsOpen && (
        <ProjectModal
          currentScene={uiScene}
          onLoadScene={loadSceneObject}
          onCreateBlank={handleCreateBlank}
          onResetProject={handleResetProject}
          onClose={() => setProjectsOpen(false)}
        />
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {addMenuOpen && (
        <AddMenuModal
          title="Add to Scene"
          items={addMenuItems}
          onClose={() => setAddMenuOpen(false)}
        />
      )}
      {importOpen && (
        <ImportAssetModal
          onAssetReady={handleAssetReady}
          onClose={() => setImportOpen(false)}
        />
      )}
      {shortcutToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 py-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--panel)]/95 text-[var(--accent)] shadow-lg font-mono text-[11px] font-semibold backdrop-blur-sm"
        >
          {shortcutToast}
        </div>
      )}
    </div>
  );
}
