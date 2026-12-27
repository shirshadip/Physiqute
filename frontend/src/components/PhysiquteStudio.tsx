"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  computeObjectForces,
  resetScenePositions,
  stepScenePhysics,
} from "@/lib/engine-2d";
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
import { Viewport2D, type OverlayFlags } from "./Viewport2D";

export function PhysiquteStudio() {
  const presets = useMemo(() => buildPresetScenes(), []);
  const [darkMode, setDarkMode] = useState(true);
  const [sceneId, setSceneId] = useState(presets[0].id);
  const [scene, setScene] = useState<ExperimentScene>(() => cloneScene(presets[0]));
  const [selected, setSelected] = useState<SelectedEntity | null>({
    kind: "object",
    id: presets[0].objects[0].id,
  });

  const [leftTab, setLeftTab] = useState<"add" | "outliner">("add");
  const [exprTab, setExprTab] = useState<"equations" | "interactions" | "derivation" | "values">("equations");
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [simTime, setSimTime] = useState(0);
  const [overlays, setOverlays] = useState<OverlayFlags>({
    grid: true,
    vectors: true,
    fields: true,
    regions: true,
    trails: true,
    labels: true,
  });

  const [forcesByObject, setForcesByObject] = useState<Record<string, ForceBreakdown>>({});
  const [trailsByObject, setTrailsByObject] = useState<Record<string, TrailPoint[]>>({});

  // Working simulation ref so rAF never drops edits or triggers stale closures
  const sceneRef = useRef<ExperimentScene>(scene);
  const trailsRef = useRef<Record<string, TrailPoint[]>>({});
  const trailTickRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const computeSnapshot = useCallback((s: ExperimentScene) => {
    const out: Record<string, ForceBreakdown> = {};
    for (const obj of s.objects) out[obj.id] = computeObjectForces(obj, s);
    setForcesByObject(out);
  }, []);

  // Initial force readouts on mount
  useEffect(() => {
    const timer = window.setTimeout(() => computeSnapshot(sceneRef.current), 0);
    return () => window.clearTimeout(timer);
  }, [computeSnapshot]);

  // Real-time 2D physics loop (client-side preview)
  useEffect(() => {
    if (!playing) {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const loop = (now: number) => {
      if (lastFrameRef.current !== null) {
        const dt = Math.min(0.04, (now - lastFrameRef.current) / 1000) * speed;
        const working = cloneScene(sceneRef.current);
        const forces = stepScenePhysics(working, dt);

        sceneRef.current = working;
        setScene(working);
        setForcesByObject(forces);
        setSimTime((prev) => prev + dt);

        trailTickRef.current += 1;
        if (trailTickRef.current % 3 === 0) {
          const nextTrails = { ...trailsRef.current };
          for (const obj of working.objects) {
            if (!obj.visible || obj.physics.isStatic) continue;
            const prevPts = nextTrails[obj.id] ?? [];
            const pt = { x: obj.physics.position.x, y: obj.physics.position.y };
            const last = prevPts[prevPts.length - 1];
            if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.06) {
              nextTrails[obj.id] = [...prevPts.slice(-90), pt];
            }
          }
          trailsRef.current = nextTrails;
          setTrailsByObject(nextTrails);
        }
      }
      lastFrameRef.current = now;
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed]);

  const loadPreset = (id: string) => {
    const target = presets.find((p) => p.id === id);
    if (!target) return;
    const fresh = cloneScene(target);
    sceneRef.current = fresh;
    trailsRef.current = {};
    setSceneId(id);
    setScene(fresh);
    setTrailsByObject({});
    setSimTime(0);
    setSelected(fresh.objects[0] ? { kind: "object", id: fresh.objects[0].id } : null);
    computeSnapshot(fresh);
    setPlaying(true);
  };

  const handleReset = () => {
    const next = cloneScene(sceneRef.current);
    resetScenePositions(next);
    sceneRef.current = next;
    trailsRef.current = {};
    setScene(next);
    setTrailsByObject({});
    setSimTime(0);
    computeSnapshot(next);
  };

  const handleStep = () => {
    setPlaying(false);
    const next = cloneScene(sceneRef.current);
    const forces = stepScenePhysics(next, 0.05);
    sceneRef.current = next;
    setScene(next);
    setForcesByObject(forces);
    setSimTime((t) => t + 0.05);
  };

  const mutateScene = useCallback(
    (fn: (draft: ExperimentScene) => void) => {
      const next = cloneScene(sceneRef.current);
      fn(next);
      sceneRef.current = next;
      setScene(next);
      computeSnapshot(next);
    },
    [computeSnapshot]
  );

  const handleAddObject = (geometry: string) => {
    const item = OBJECT_CATALOG.find((c) => c.geometry === geometry);
    if (!item) return;
    const offsetX = ((scene.objects.length % 5) - 2) * 0.9;
    const newObj = createObjectFromCatalog(item, { x: offsetX, y: 4.8, z: 0 });
    mutateScene((d) => {
      d.objects.push(newObj);
      if (geometry === "spring") {
        d.constraints.push({
          id: nextId("cst_spring"),
          name: `Spring (${newObj.name})`,
          visible: true,
          anchor: { x: offsetX, y: 6.4, z: 0 },
          targetObjectId: newObj.id,
          restLength: 1.6,
          stiffness: 16,
          damping: 0.5,
        });
      }
    });
    setSelected({ kind: "object", id: newObj.id });
    setLeftOpen(false);
  };

  const handleAddEnvironment = (kind: EnvironmentRegion["kind"]) => {
    const env = createEnvironment(kind);
    mutateScene((d) => {
      d.environments.push(env);
    });
    setSelected({ kind: "environment", id: env.id });
    setLeftOpen(false);
  };

  const handleAddField = (kind: PhysicalField["kind"]) => {
    if (kind === "custom") return;
    const field = createField(kind);
    mutateScene((d) => {
      d.fields.push(field);
    });
    setSelected({ kind: "field", id: field.id });
    setLeftOpen(false);
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    mutateScene((d) => {
      if (selected.kind === "object") {
        d.objects = d.objects.filter((o) => o.id !== selected.id);
        d.constraints = d.constraints.filter((c) => c.targetObjectId !== selected.id);
      } else if (selected.kind === "environment") {
        d.environments = d.environments.filter((e) => e.id !== selected.id);
      } else if (selected.kind === "field") {
        d.fields = d.fields.filter((f) => f.id !== selected.id);
      }
    });
    setSelected(null);
  };

  const selectedObj: PhysicalObject | undefined =
    selected?.kind === "object"
      ? scene.objects.find((o) => o.id === selected.id)
      : scene.objects.find((o) => !o.physics.isStatic) ?? scene.objects[0];

  const selectedForce = selectedObj ? forcesByObject[selectedObj.id] : undefined;

  const totalKE = Object.values(forcesByObject).reduce((acc, f) => acc + f.kineticEnergy, 0);
  const totalPE = Object.values(forcesByObject).reduce((acc, f) => acc + f.potentialEnergy, 0);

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
      <header className="h-14 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)] z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)]"
            aria-label="Toggle shapes and outliner"
          >
            <MenuIcon />
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white shrink-0 border border-[var(--border)]">
              <Image
                src="/logo.png"
                alt="Physiqute prism logo"
                width={32}
                height={32}
                className="w-full h-full object-contain"
                priority
              />
            </div>
            <div className="leading-tight min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold tracking-tight text-sm sm:text-base">
                  Physiqute
                </span>
                <span className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border)]">
                  3D-First · 2D View
                </span>
              </div>
            </div>
          </div>

          {/* Preset Scene Picker */}
          <select
            value={sceneId}
            onChange={(e) => loadPreset(e.target.value)}
            aria-label="Select preset experiment scene"
            className="ml-2 max-w-[160px] sm:max-w-[260px] text-xs px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)] cursor-pointer focus:outline-none focus:border-[var(--accent)]"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status Chip */}
        <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--panel-alt)] border border-[var(--border)] text-[11px]">
          <span className={`w-2 h-2 rounded-full ${playing ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
          <span className="text-[var(--fg-muted)]">Preview Solver · Client-side 2D</span>
          <span className="text-[var(--border)]">|</span>
          <span className="font-mono text-[var(--fg)]">
            {scene.objects.length} obj · {scene.environments.length} env · {scene.fields.length} fields
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
          >
            {darkMode ? "☀ Light" : "🌙 Dark"}
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="lg:hidden px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-xs flex items-center gap-1"
            aria-label="Toggle inspector"
          >
            <SlidersIcon />
          </button>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

      {/* Main UI.drawio Layout: Full-height Left (Add + Outliner) | (Center Viewport + Right Inspector) over Bottom Expressions */}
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

        {/* LEFT PANEL: Add Palette + Scene Outliner */}
        <aside
          className={`${
            leftOpen ? "translate-x-0" : "-translate-x-full"
          } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 left-0 z-30 w-60 shrink-0 bg-[var(--panel)] border-r border-[var(--border)] flex flex-col pt-14 lg:pt-0`}
        >
          <div className="grid grid-cols-2 border-b border-[var(--border)] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLeftTab("add")}
              className={`py-2.5 cursor-pointer border-b-2 transition ${
                leftTab === "add"
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              + Add
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("outliner")}
              className={`py-2.5 cursor-pointer border-b-2 transition ${
                leftTab === "outliner"
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              Outliner ({scene.objects.length + scene.environments.length + scene.fields.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {leftTab === "add" ? (
              <>
                {/* Environment Regions */}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 px-1 mb-1.5">
                    Environments
                  </div>
                  <div className="space-y-1">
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
                </div>

                {/* Physical Fields */}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-400 px-1 mb-1.5">
                    Physical Fields
                  </div>
                  <div className="space-y-1">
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
                </div>

                {/* Object Categories */}
                {objCategories.map((cat) => {
                  const items = OBJECT_CATALOG.filter((o) => o.category === cat);
                  return (
                    <div key={cat}>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] px-1 mb-1.5">
                        {cat}
                      </div>
                      <div className="space-y-1">
                        {items.map((item) => (
                          <button
                            key={item.geometry}
                            type="button"
                            onClick={() => handleAddObject(item.geometry)}
                            className={`w-full text-left px-2 py-1.5 rounded-md border border-transparent hover:border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-start gap-2 cursor-pointer ${
                              item.previewSimulated ? "" : "opacity-55"
                            }`}
                          >
                            <span className="mt-0.5 shrink-0 text-[var(--fg-muted)]">
                              <ShapeIcon id={item.geometry} className="w-4 h-4" />
                            </span>
                            <span className="min-w-0 leading-tight">
                              <span className="flex items-center gap-1 text-xs font-semibold">
                                {item.label}
                                {!item.previewSimulated && (
                                  <span className="text-[9px] px-1 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                                    3D/Soon
                                  </span>
                                )}
                              </span>
                              <span className="block text-[10px] text-[var(--fg-muted)]">{item.description}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              /* BLENDER-STYLE SCENE OUTLINER */
              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] px-1 mb-1">
                    Physical Objects ({scene.objects.length})
                  </div>
                  {scene.objects.map((o) => {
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
                              });
                            }}
                            className="p-0.5 hover:text-[var(--fg)] opacity-70 hover:opacity-100"
                            title="Toggle visibility"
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
                              });
                              if (active) setSelected(null);
                            }}
                            className="p-0.5 text-red-400 opacity-60 hover:opacity-100"
                            title="Delete"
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
                    Environments ({scene.environments.length})
                  </div>
                  {scene.environments.map((env) => {
                    const active = selected?.kind === "environment" && selected.id === env.id;
                    return (
                      <div
                        key={env.id}
                        onClick={() => setSelected({ kind: "environment", id: env.id })}
                        className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded cursor-pointer ${
                          active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "hover:bg-[var(--panel-alt)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <ShapeIcon id={env.kind} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{env.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            mutateScene((d) => {
                              const t = d.environments.find((x) => x.id === env.id);
                              if (t) t.visible = !t.visible;
                            });
                          }}
                          className="p-0.5 opacity-70 hover:opacity-100"
                        >
                          <EyeIcon off={!env.visible} />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-400 px-1 mb-1">
                    Physical Fields ({scene.fields.length})
                  </div>
                  {scene.fields.map((f) => {
                    const active = selected?.kind === "field" && selected.id === f.id;
                    return (
                      <div
                        key={f.id}
                        onClick={() => setSelected({ kind: "field", id: f.id })}
                        className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded cursor-pointer ${
                          active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "hover:bg-[var(--panel-alt)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <ShapeIcon id={f.kind} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{f.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            mutateScene((d) => {
                              const t = d.fields.find((x) => x.id === f.id);
                              if (t) t.enabled = !t.enabled;
                            });
                          }}
                          className="p-0.5 opacity-70 hover:opacity-100"
                        >
                          <EyeIcon off={!f.enabled} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER + RIGHT + BOTTOM */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* CENTER: 2D Viewport */}
            <main className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
              {/* Top Overlay Toggles */}
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none z-10">
                <div className="flex items-center gap-1 pointer-events-auto flex-wrap">
                  {(
                    [
                      ["grid", "Grid"],
                      ["regions", "Regions"],
                      ["fields", "Fields / Flow"],
                      ["vectors", "Vectors"],
                      ["trails", "Trails"],
                      ["labels", "Labels"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOverlays((o) => ({ ...o, [key]: !o[key] }))}
                      className={`px-2 py-1 rounded text-[11px] font-medium border backdrop-blur-sm cursor-pointer ${
                        overlays[key]
                          ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                          : "bg-[var(--panel)]/80 border-[var(--border)] text-[var(--fg-muted)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-h-0">
                <Viewport2D
                  scene={scene}
                  forcesByObject={forcesByObject}
                  trailsByObject={trailsByObject}
                  selected={selected}
                  overlays={overlays}
                  time={simTime}
                  isPlaying={playing}
                  onSelect={setSelected}
                  onMoveObject={(id, x, y) =>
                    mutateScene((d) => {
                      const o = d.objects.find((obj) => obj.id === id);
                      if (!o) return;
                      o.transform.position.x = x;
                      o.transform.position.y = y;
                      o.physics.position.x = x;
                      o.physics.position.y = y;
                      o.physics.velocity = { ...o.physics.initialVelocity };
                    })
                  }
                  onMoveEnvironment={(id, x, y) =>
                    mutateScene((d) => {
                      const env = d.environments.find((r) => r.id === id);
                      if (!env) return;
                      env.center.x = x;
                      env.center.y = y;
                    })
                  }
                  onMoveAnchor={(cid, x, y) =>
                    mutateScene((d) => {
                      const c = d.constraints.find((k) => k.id === cid);
                      if (!c) return;
                      c.anchor.x = x;
                      c.anchor.y = y;
                    })
                  }
                />
              </div>

              {/* Playback Bar */}
              <div className="shrink-0 px-3 py-2 bg-[var(--panel)] border-t border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="h-8 px-3 rounded-md bg-[var(--accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                  >
                    {playing ? <PauseIcon /> : <PlayIcon />}
                    {playing ? "Pause" : "Run"}
                  </button>
                  <button
                    type="button"
                    onClick={handleStep}
                    className="h-8 w-8 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center justify-center cursor-pointer"
                    title="Step (+0.05s)"
                  >
                    <StepIcon />
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="h-8 px-2.5 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center gap-1 text-xs cursor-pointer"
                    title="Reset to initial positions"
                  >
                    <ResetIcon />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                </div>

                <div className="font-mono text-xs text-[var(--fg-muted)]">
                  t = <span className="text-[var(--fg)] font-semibold">{simTime.toFixed(2)} s</span>
                  <span className="hidden sm:inline"> · E = {(totalKE + totalPE).toFixed(1)} J</span>
                </div>

                <div className="flex items-center gap-1 bg-[var(--panel-alt)] border border-[var(--border)] rounded-md p-0.5">
                  {[0.25, 0.5, 1, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`px-1.5 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                        speed === sp
                          ? "bg-[var(--accent)] text-slate-950 font-bold"
                          : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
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
                  Inspector · Properties
                </h2>
              </div>
              <InspectorPanel
                scene={scene}
                selected={selected}
                onUpdateObject={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.objects.findIndex((o) => o.id === id);
                    if (idx !== -1) d.objects[idx] = patch(d.objects[idx]);
                  })
                }
                onUpdateEnvironment={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.environments.findIndex((e) => e.id === id);
                    if (idx !== -1) d.environments[idx] = patch(d.environments[idx]);
                  })
                }
                onUpdateField={(id, patch) =>
                  mutateScene((d) => {
                    const idx = d.fields.findIndex((f) => f.id === id);
                    if (idx !== -1) d.fields[idx] = patch(d.fields[idx]);
                  })
                }
                onDeleteSelected={handleDeleteSelected}
              />
            </aside>
          </div>

          {/* BOTTOM: Expressions & Interactions Area */}
          <section className="h-44 sm:h-40 shrink-0 bg-[var(--panel)] border-t border-[var(--border)] flex flex-col overflow-hidden">
            <div className="px-3 py-1.5 border-b border-[var(--border)] flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mr-1.5">
                  Expressions
                </span>
                {(
                  [
                    ["equations", "Force Breakdown"],
                    ["interactions", "Active Regions & Fields"],
                    ["derivation", "Equations"],
                    ["values", "Telemetry"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setExprTab(id)}
                    className={`px-2 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
                      exprTab === id
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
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

            <div className="flex-1 overflow-y-auto px-3.5 py-2.5 text-xs">
              {!selectedObj || !selectedForce ? (
                <p className="text-[var(--fg-muted)]">Select or add a physical object to inspect its forces and active environmental interactions.</p>
              ) : exprTab === "equations" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono">
                  {[
                    { k: "Gravity Fg", v: selectedForce.gravity, color: "text-red-400" },
                    { k: "Air/Fluid Drag", v: selectedForce.drag, color: "text-cyan-400" },
                    { k: "Buoyancy Fb", v: selectedForce.buoyancy, color: "text-emerald-400" },
                    { k: "E + B Fields", v: { x: selectedForce.electric.x + selectedForce.magnetic.x, y: selectedForce.electric.y + selectedForce.magnetic.y, z: 0 }, color: "text-purple-400" },
                    { k: "Spring / Contact", v: { x: selectedForce.spring.x + selectedForce.normal.x + selectedForce.friction.x, y: selectedForce.spring.y + selectedForce.normal.y + selectedForce.friction.y, z: 0 }, color: "text-amber-400" },
                    { k: "Net Force ΣF", v: selectedForce.net, color: "text-[var(--fg)]" },
                  ].map((item) => (
                    <div key={item.k} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)] truncate">{item.k}</div>
                      <div className={`font-semibold mt-0.5 ${item.color}`}>
                        |{vecMag(item.v).toFixed(2)}| N
                      </div>
                      <div className="text-[10px] text-[var(--fg-muted)]">
                        ({item.v.x.toFixed(1)}, {item.v.y.toFixed(1)})
                      </div>
                    </div>
                  ))}
                </div>
              ) : exprTab === "interactions" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-1">
                      Overlapping Environment Regions
                    </div>
                    {selectedForce.activeEnvironments.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedForce.activeEnvironments.map((n) => (
                          <span key={n} className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-mono text-[11px]">
                            {n}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[var(--fg-muted)]">Outside all regions (defaults to empty vacuum)</span>
                    )}
                    <div className="mt-1.5 text-[11px] font-mono text-[var(--fg-muted)]">
                      Ambient T = {selectedForce.ambientTemperatureK.toFixed(1)} K · Submerged = {(selectedForce.submergedFraction * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-purple-400 mb-1">
                      Active Physical Fields
                    </div>
                    {selectedForce.activeFields.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedForce.activeFields.map((n) => (
                          <span key={n} className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 font-mono text-[11px]">
                            {n}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[var(--fg-muted)]">No active fields overlapping</span>
                    )}
                    <div className="mt-1.5 text-[11px] font-mono text-[var(--fg-muted)]">
                      {selectedForce.onIncline
                        ? selectedForce.isStaticHeld
                          ? "Contact: Static friction hold on incline"
                          : "Contact: Sliding on incline"
                        : "Motion: Free body in shared space"}
                    </div>
                  </div>
                </div>
              ) : exprTab === "derivation" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px] text-[var(--fg-muted)]">
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                    <span className="text-[var(--fg)] font-semibold">Newton 2nd Law:</span> ΣF = m·a = Fg + Fd + Fb + Fe + Fm + Fs + N + f
                  </div>
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                    <span className="text-[var(--fg)] font-semibold">Aerodynamic Drag:</span> Fd = −½·ρ·Cd·A·|v − v_wind|·(v − v_wind)
                  </div>
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                    <span className="text-[var(--fg)] font-semibold">Buoyancy:</span> Fb = −ρ_fluid · V · f_sub · g
                  </div>
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                    <span className="text-[var(--fg)] font-semibold">Lorentz Force:</span> Fem = q·(E + v × B)
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 font-mono">
                  {[
                    { k: "Pos (m)", v: `${selectedObj.physics.position.x.toFixed(2)}, ${selectedObj.physics.position.y.toFixed(2)}, 0` },
                    { k: "Vel (m/s)", v: `${vecMag(selectedObj.physics.velocity).toFixed(2)}` },
                    { k: "Accel (m/s²)", v: `${vecMag(selectedObj.physics.acceleration).toFixed(2)}` },
                    { k: "Temp (K)", v: `${selectedObj.physics.currentTemp.toFixed(1)}` },
                    { k: "Kinetic E", v: `${selectedForce.kineticEnergy.toFixed(2)} J` },
                    { k: "Potential E", v: `${selectedForce.potentialEnergy.toFixed(2)} J` },
                    { k: "Scene E", v: `${(totalKE + totalPE).toFixed(2)} J` },
                  ].map((m) => (
                    <div key={m.k} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">{m.k}</div>
                      <div className="font-semibold text-[var(--fg)] mt-0.5 truncate">{m.v}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
