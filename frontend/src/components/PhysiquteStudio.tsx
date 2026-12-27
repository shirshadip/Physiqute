"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { publishSimulationTelemetry } from "@/graphing/physicsBridge";
import {
  computeObjectForces,
  resetScenePositions,
  stepSceneFixed,
  stepScenePhysics,
} from "@/lib/engine-2d";
import { HistoryStack } from "@/lib/history";
import type { TelemetrySample } from "@/lib/persistence";
import {
  buildPresetScenes,
  createEnvironment,
  createField,
  createObjectFromCatalog,
  ENVIRONMENT_CATALOG,
  FIELD_CATALOG,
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
import { computeConservationReport, SphFluid2D, SphFluid3D } from "@/physics";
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
import { InspectorPanel } from "./InspectorPanel";
import { ProjectModal } from "./ProjectModal";
import { SphViewport } from "./SphViewport";
import { TelemetryGraphs } from "./TelemetryGraphs";
import { Viewport2D, type OverlayFlags } from "./Viewport2D";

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
  const [darkMode, setDarkMode] = useState(true);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [sceneId, setSceneId] = useState(presets[0].id);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [uiScene, setUiScene] = useState<ExperimentScene>(() => cloneScene(presets[0]));
  const [selected, setSelected] = useState<SelectedEntity | null>({
    kind: "object",
    id: presets[0].objects[0].id,
  });

  const [leftTab, setLeftTab] = useState<"add" | "outliner">("add");
  const [exprTab, setExprTab] = useState<
    "equations" | "graphs" | "forces" | "interactions" | "conservation" | "values"
  >("equations");
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);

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
  });

  const [forcesSnap, setForcesSnap] = useState<Record<string, ForceBreakdown>>({});
  const [samples, setSamples] = useState<TelemetrySample[]>([]);
  const [initialEnergy, setInitialEnergy] = useState<number | null>(null);

  const sceneRef = useRef<ExperimentScene>(cloneScene(presets[0]));
  const forcesRef = useRef<Record<string, ForceBreakdown>>({});
  const trailsRef = useRef<Record<string, TrailPoint[]>>({});
  const timeRef = useRef(0);
  const draggedObjectRef = useRef<string | null>(null);
  const accumRef = useRef(0);
  const lastRafRef = useRef<number | null>(null);
  const lastHudSyncRef = useRef(0);
  const trailTickRef = useRef(0);
  const sph2dRef = useRef<SphFluid2D>(new SphFluid2D(360));
  const sph3dRef = useRef<SphFluid3D>(new SphFluid3D(420));
  const historyRef = useRef<HistoryStack<ExperimentScene>>(new HistoryStack(25));

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const recomputeForces = useCallback(() => {
    const out: Record<string, ForceBreakdown> = {};
    for (const obj of sceneRef.current.objects) {
      out[obj.id] = computeObjectForces(obj, sceneRef.current, FIXED_DT);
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
        while (accumRef.current >= FIXED_DT && subCount < 8) {
          forcesRef.current = stepSceneFixed(sceneRef.current, FIXED_DT, draggedObjectRef.current);
          timeRef.current += FIXED_DT;
          accumRef.current -= FIXED_DT;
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

  const loadPreset = (id: string) => {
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

  const handleStep = () => {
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
  };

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

  // Keyboard shortcuts: Space = Play/Pause, Ctrl+Z = Undo, Ctrl+Y = Redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo]);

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
    setSelected({ kind: "object", id: newObj.id });
    setLeftOpen(false);
  };

  const handleAddEnvironment = (kind: EnvironmentRegion["kind"]) => {
    const env = createEnvironment(kind);
    mutateScene((d) => d.environments.push(env), true, true, true);
    setSphMode(false);
    setSelected({ kind: "environment", id: env.id });
    setLeftOpen(false);
  };

  const handleAddField = (kind: PhysicalField["kind"]) => {
    if (kind === "custom") return;
    const field = createField(kind);
    mutateScene((d) => d.fields.push(field), true, true, true);
    setSphMode(false);
    setSelected({ kind: "field", id: field.id });
    setLeftOpen(false);
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    mutateScene(
      (d) => {
        if (selected.kind === "object") {
          d.objects = d.objects.filter((o) => o.id !== selected.id);
          d.constraints = d.constraints.filter((c) => c.targetObjectId !== selected.id);
          delete trailsRef.current[selected.id];
        } else if (selected.kind === "environment") {
          d.environments = d.environments.filter((e) => e.id !== selected.id);
        } else if (selected.kind === "field") {
          d.fields = d.fields.filter((f) => f.id !== selected.id);
        }
      },
      true,
      true,
      true
    );
    setSelected(null);
  };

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

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* Top Bar */}
      <header className="h-14 shrink-0 px-2.5 sm:px-4 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)] z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)]"
            aria-label="Toggle shapes and outliner"
          >
            <MenuIcon />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white border border-[var(--border)]">
              <Image src="/logo.png" alt="Physiqute logo" width={32} height={32} className="w-full h-full object-contain" priority />
            </div>
            <span className="hidden sm:inline font-bold tracking-tight text-sm sm:text-base">
              Physiqute
            </span>
          </div>

          {/* 3D / 2D Mode Switcher */}
          <div className="flex items-center p-0.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setViewMode("3d")}
              className={`px-2 py-1 rounded cursor-pointer ${
                viewMode === "3d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode("2d")}
              className={`px-2 py-1 rounded cursor-pointer ${
                viewMode === "2d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              2D
            </button>
          </div>

          {/* Preset Picker */}
          <select
            value={sphMode ? "__sph__" : sceneId}
            onChange={(e) => loadPreset(e.target.value)}
            aria-label="Select preset experiment"
            className="max-w-[140px] sm:max-w-[230px] text-xs px-2 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)] cursor-pointer"
          >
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

        <div className="flex items-center gap-1.5">
          <div className="hidden md:flex items-center gap-1">
            <button type="button" onClick={handleUndo} className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] cursor-pointer hover:border-[var(--accent)]" title="Undo (Ctrl+Z)">
              ↶
            </button>
            <button type="button" onClick={handleRedo} className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] cursor-pointer hover:border-[var(--accent)]" title="Redo (Ctrl+Y)">
              ↷
            </button>
          </div>
          <Link
            href="/graphing"
            className="hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 text-xs font-semibold"
          >
            Graphing →
          </Link>
          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            Projects
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            {darkMode ? "☀" : "🌙"}
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="lg:hidden px-2 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)]"
            aria-label="Toggle inspector"
          >
            <SlidersIcon />
          </button>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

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
          } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 left-0 z-30 w-60 shrink-0 bg-[var(--panel)] border-r border-[var(--border)] flex flex-col pt-14 lg:pt-0`}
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
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] px-1 mb-1">
                    Objects ({uiScene.objects.length})
                  </div>
                  {uiScene.objects.map((o) => {
                    const active = selected?.kind === "object" && selected.id === o.id;
                    return (
                      <div
                        key={o.id}
                        onClick={() => setSelected({ kind: "object", id: o.id })}
                        className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded cursor-pointer ${
                          active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "hover:bg-[var(--panel-alt)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <ShapeIcon id={o.geometry} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{o.name}</span>
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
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
        </aside>

        {/* CENTER + RIGHT + BOTTOM */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <main className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
              {/* Overlays */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1 flex-wrap z-10 pointer-events-auto">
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
                    onClick={() => setOverlays((o) => ({ ...o, [key]: !o[key] }))}
                    className={`px-2 py-1 rounded text-[10.5px] font-medium border backdrop-blur-sm cursor-pointer ${
                      overlays[key]
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                        : "bg-[var(--panel)]/80 border-[var(--border)] text-[var(--fg-muted)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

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
                      onSelect={setSelected}
                      onTransformCommit={(id, kind, pos) =>
                        mutateScene((d) => {
                          if (kind === "object") {
                            const o = d.objects.find((x) => x.id === id);
                            if (o) {
                              o.transform.position = { ...pos };
                              o.physics.position = { ...pos };
                            }
                          } else {
                            const env = d.environments.find((x) => x.id === id);
                            if (env) env.center = { ...pos };
                          }
                        }, true, true, false)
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

              {/* Timeline / Playback Controls */}
              <div className="shrink-0 px-3 py-2 bg-[var(--panel)] border-t border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="h-8 px-3 rounded-md bg-[var(--accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {playing ? <PauseIcon /> : <PlayIcon />}
                    {playing ? "Pause" : "Run"}
                  </button>
                  <button type="button" onClick={handleStep} className="h-8 w-8 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center justify-center cursor-pointer" title="Step forward">
                    <StepIcon />
                  </button>
                  <button type="button" onClick={handleReset} className="h-8 px-2.5 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center gap-1 text-xs cursor-pointer" title="Reset">
                    <ResetIcon />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                </div>

                <div className="font-mono tabular-nums text-[11px] text-[var(--fg-muted)]">
                  t = <span className="text-[var(--fg)] font-semibold">{simTime.toFixed(2)}s</span>
                  <span className="hidden sm:inline">
                    {" "}· {sphMode ? `${viewMode === "3d" ? 420 : 360} particles` : `E=${(totalKE + totalPE).toFixed(1)}J`}
                  </span>
                </div>

                <div className="flex items-center gap-1 bg-[var(--panel-alt)] border border-[var(--border)] rounded-md p-0.5">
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

            {/* RIGHT: Inspector */}
            <aside
              className={`${
                rightOpen ? "translate-x-0" : "translate-x-full"
              } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 right-0 z-30 w-72 shrink-0 bg-[var(--panel)] border-l border-[var(--border)] flex flex-col overflow-y-auto pt-14 lg:pt-0`}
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
                onDeleteSelected={handleDeleteSelected}
              />
            </aside>
          </div>

          {/* BOTTOM: Equations (KaTeX) / Graphs / Forces / Interactions / Conservation / Telemetry */}
          <section className="h-48 sm:h-44 shrink-0 bg-[var(--panel)] border-t border-[var(--border)] flex flex-col overflow-hidden">
            <div className="px-3 py-1.5 border-b border-[var(--border)] flex items-center justify-between gap-2 overflow-x-auto">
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

            <div className="flex-1 overflow-y-auto px-3 py-2 text-xs">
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
          </section>
        </div>
      </div>

      {projectsOpen && (
        <ProjectModal
          currentScene={uiScene}
          onLoadScene={loadSceneObject}
          onClose={() => setProjectsOpen(false)}
        />
      )}
    </div>
  );
}
