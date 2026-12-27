"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  Activity,
  Box,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  Eye,
  EyeOff,
  Keyboard,
  LineChart,
  Moon,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Settings,
  SlidersHorizontal,
  Sun,
  Table2,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import {
  compileExpression,
  computeSymbolicDerivative,
  findIntersections2D,
  findRoots2D,
  linearRegression,
  simpsonIntegral,
  syncSlidersForExpressions,
  type CompiledExpression,
} from "@/graphing/evaluator";
import {
  deleteGraphProject,
  listGraphProjects,
  saveGraphProject,
  validateGraphProjectJson,
  type SavedGraphRecord,
} from "@/graphing/persistence";
import { readSimulationTelemetry } from "@/graphing/physicsBridge";
import { buildGraphPresets } from "@/graphing/presets";
import {
  GRAPH_PALETTE,
  type GraphExpression,
  type GraphMode,
  type GraphProject,
} from "@/graphing/types";
import { HistoryStack } from "@/lib/history";
import { triggerFileDownload } from "@/lib/persistence";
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
import { AddMenuModal, type AddMenuItem } from "../AddMenuModal";
import { ResizeHandle } from "../ResizeHandle";
import { ShortcutsModal } from "../ShortcutsModal";
import { Button } from "../ui/button";
import { GraphCanvas2D } from "./GraphCanvas2D";

const GraphCanvas3D = dynamic(
  () => import("./GraphCanvas3D").then((m) => m.GraphCanvas3D),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-[var(--canvas-bg)] text-xs font-mono text-[var(--fg-muted)]">
        Loading 3D Graphing Engine…
      </div>
    ),
  }
);

function InlineTex({ latex }: { latex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { throwOnError: false, displayMode: false, strict: false });
    } catch {
      return latex;
    }
  }, [latex]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export function GraphingStudio() {
  const presets = useMemo(() => buildGraphPresets(), []);
  const [darkMode, setDarkMode] = useState(true);
  const [project, setProject] = useState<GraphProject>(() =>
    JSON.parse(JSON.stringify(presets[0])) as GraphProject
  );
  const [mode, setMode] = useState<GraphMode>("3d");
  const userChoseModeRef = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(presets[0].expressions[0].id);
  const [selectedIds, setSelectedIds] = useState<string[]>([presets[0].expressions[0].id]);

  // Panels
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(304);
  const [rightWidth, setRightWidth] = useState(272);
  const [savedList, setSavedList] = useState<SavedGraphRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [bridgeMetric, setBridgeMetric] = useState<"y" | "speed" | "accel" | "ke" | "pe" | "totalE">("y");

  const settingsRef = useRef<AppSettings>(DEFAULT_APP_SETTINGS);
  const projectRef = useRef<GraphProject>(project);
  const selectedIdRef = useRef<string | null>(selectedId);
  const selectedIdsRef = useRef<string[]>(selectedIds);
  const clipboardRef = useRef<GraphExpression[]>([]);
  const historyRef = useRef(new HistoryStack<GraphProject>(30));
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  // Hydrate theme & viewport-aware default + subscribe to live Settings changes
  useEffect(() => {
    const applyDefault = () => {
      const loaded = loadAppSettings();
      settingsRef.current = loaded;
      setDarkMode(loaded.theme === "dark");
      if (userChoseModeRef.current) return;
      if (loaded.defaultViewMode === "2d") {
        setMode("2d");
      } else if (loaded.defaultViewMode === "3d") {
        setMode("3d");
      } else {
        setMode(window.innerWidth < 768 ? "2d" : "3d");
      }
    };
    const onResize = () => {
      if (userChoseModeRef.current) return;
      if (settingsRef.current.defaultViewMode === "auto") {
        setMode(window.innerWidth < 768 ? "2d" : "3d");
      }
    };
    const t = window.setTimeout(applyDefault, 0);
    const unsub = subscribeAppSettings((next) => {
      settingsRef.current = next;
      setDarkMode(next.theme === "dark");
    });
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(t);
      unsub();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      const updated: AppSettings = { ...settingsRef.current, theme: next ? "dark" : "light" };
      settingsRef.current = updated;
      saveAppSettings(updated);
      return next;
    });
  }, []);

  // Compile all expressions safely via mathjs AST (memoized!)
  const compiledMap = useMemo<Record<string, CompiledExpression>>(() => {
    const map: Record<string, CompiledExpression> = {};
    for (const expr of project.expressions) {
      map[expr.id] = compileExpression(expr.raw);
    }
    return map;
  }, [project.expressions]);

  // Build slider variable scope
  const scope = useMemo<Record<string, number>>(() => {
    const s: Record<string, number> = {};
    for (const sl of project.sliders) s[sl.name] = sl.value;
    return s;
  }, [project.sliders]);

  // Sync & prune sliders (removes orphaned sliders & stops their animations when expressions change/delete!)
  const syncSliders = useCallback((nextProject: GraphProject): GraphProject => {
    return {
      ...nextProject,
      sliders: syncSlidersForExpressions(nextProject.expressions, nextProject.sliders),
    };
  }, []);

  const updateProject = useCallback(
    (fn: (p: GraphProject) => GraphProject, recordUndo = true) => {
      setProject((prev) => {
        if (recordUndo) historyRef.current.push(JSON.parse(JSON.stringify(prev)) as GraphProject);
        return fn(prev);
      });
    },
    []
  );

  // Smooth slider animation loop (throttled ~30fps so R3F surfaces stay snappy!)
  const hasPlayingSlider = project.sliders.some((s) => s.playing);
  useEffect(() => {
    if (!hasPlayingSlider) return;
    let rafId = 0;
    let last = performance.now();
    let acc = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc >= 0.033) {
        const stepDt = acc;
        acc = 0;
        setProject((prev) => ({
          ...prev,
          sliders: prev.sliders.map((sl) => {
            if (!sl.playing) return sl;
            const span = Math.max(0.01, sl.max - sl.min);
            const dir = sl.reverse ? -1 : 1;
            let val = sl.value + dir * stepDt * sl.speed * (span * 0.2);
            if (val > sl.max) val = sl.loop ? sl.min : sl.max;
            if (val < sl.min) val = sl.loop ? sl.max : sl.min;
            return { ...sl, value: +val.toFixed(3) };
          }),
        }));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasPlayingSlider]);

  const handleAddExpression = useCallback(
    (rawOverride?: string, labelOverride?: string) => {
      const newExpr: GraphExpression = {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: labelOverride ?? `Expression ${projectRef.current.expressions.length + 1}`,
        raw: rawOverride ?? (mode === "3d" ? "z = cos(x) * sin(y)" : "y = sin(x)"),
        visible: true,
        color: GRAPH_PALETTE[projectRef.current.expressions.length % GRAPH_PALETTE.length],
        lineWidth: 2.2,
        opacity: 0.9,
        dashed: false,
        wireframe: false,
        resolution: mode === "3d" ? 44 : 180,
        domainMin: -6,
        domainMax: 6,
      };
      updateProject((p) => syncSliders({ ...p, expressions: [...p.expressions, newExpr] }));
      setSelectedId(newExpr.id);
      setSelectedIds([newExpr.id]);
    },
    [mode, updateProject, syncSliders]
  );

  const handleSelectAll = useCallback(() => {
    const ids = projectRef.current.expressions.map((e) => e.id);
    if (ids.length === 0) return;
    setSelectedIds(ids);
    setSelectedId(ids[0]);
    setStatusMsg(`Selected ${ids.length} expression${ids.length === 1 ? "" : "s"}`);
    window.setTimeout(() => setStatusMsg(""), 1400);
  }, []);

  const getActiveExprIds = useCallback((): string[] => {
    const valid = new Set(projectRef.current.expressions.map((e) => e.id));
    const multi = selectedIdsRef.current.filter((id) => valid.has(id));
    if (multi.length > 0) return multi;
    if (selectedIdRef.current && valid.has(selectedIdRef.current)) return [selectedIdRef.current];
    return [];
  }, []);

  const handleCopyExprs = useCallback((): boolean => {
    const ids = new Set(getActiveExprIds());
    const chosen = projectRef.current.expressions.filter((e) => ids.has(e.id));
    if (chosen.length === 0) return false;
    clipboardRef.current = chosen.map((e) => ({ ...e }));
    setStatusMsg(`Copied ${chosen.length} expression${chosen.length === 1 ? "" : "s"}`);
    window.setTimeout(() => setStatusMsg(""), 1400);
    return true;
  }, [getActiveExprIds]);

  const handleDeleteExprIds = useCallback(
    (idsToDelete: string[]) => {
      if (idsToDelete.length === 0) return;
      const delSet = new Set(idsToDelete);
      updateProject((p) =>
        syncSliders({
          ...p,
          expressions: p.expressions.filter((x) => !delSet.has(x.id)),
        })
      );
      setSelectedIds((prev) => prev.filter((id) => !delSet.has(id)));
      setSelectedId((prev) => (prev && delSet.has(prev) ? null : prev));
    },
    [updateProject, syncSliders]
  );

  const handleCutExprs = useCallback(() => {
    const ids = getActiveExprIds();
    if (ids.length > 0 && handleCopyExprs()) {
      handleDeleteExprIds(ids);
      setStatusMsg(`Cut ${ids.length} expression${ids.length === 1 ? "" : "s"}`);
      window.setTimeout(() => setStatusMsg(""), 1400);
    }
  }, [getActiveExprIds, handleCopyExprs, handleDeleteExprIds]);

  const handlePasteExprs = useCallback(() => {
    if (clipboardRef.current.length === 0) {
      setStatusMsg("Clipboard is empty");
      window.setTimeout(() => setStatusMsg(""), 1400);
      return;
    }
    const copies = clipboardRef.current.map((src, i) => ({
      ...src,
      id: `ex_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      label: `${src.label} (Copy)`,
    }));
    updateProject((p) => syncSliders({ ...p, expressions: [...p.expressions, ...copies] }));
    setSelectedIds(copies.map((c) => c.id));
    setSelectedId(copies[0].id);
    setStatusMsg(`Pasted ${copies.length} expression${copies.length === 1 ? "" : "s"}`);
    window.setTimeout(() => setStatusMsg(""), 1400);
  }, [updateProject, syncSliders]);

  const handleDuplicateExprs = useCallback(() => {
    const ids = new Set(getActiveExprIds());
    const chosen = projectRef.current.expressions.filter((e) => ids.has(e.id));
    if (chosen.length === 0) return;
    const copies = chosen.map((src, i) => ({
      ...src,
      id: `ex_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      label: `${src.label} (Copy)`,
    }));
    updateProject((p) => syncSliders({ ...p, expressions: [...p.expressions, ...copies] }));
    setSelectedIds(copies.map((c) => c.id));
    setSelectedId(copies[0].id);
    setStatusMsg(`Duplicated ${copies.length} expression${copies.length === 1 ? "" : "s"}`);
    window.setTimeout(() => setStatusMsg(""), 1400);
  }, [getActiveExprIds, updateProject, syncSliders]);

  const handleSave = useCallback(() => {
    saveGraphProject(project);
    setSavedList(listGraphProjects());
    setStatusMsg(`Saved "${project.name}".`);
    window.setTimeout(() => setStatusMsg(""), 2500);
  }, [project]);

  const handleImportPhysicsTelemetry = () => {
    const packet = readSimulationTelemetry();
    if (!packet || packet.samples.length === 0) {
      setStatusMsg("No simulation data yet — run an experiment on / first!");
      window.setTimeout(() => setStatusMsg(""), 3500);
      return;
    }
    const pts = packet.samples.map((s) => ({ x: +s.t.toFixed(3), y: +s[bridgeMetric].toFixed(3) }));
    const tblId = `tbl_phys_${bridgeMetric}`;
    updateProject((p) => {
      const filtered = p.tables.filter((t) => t.id !== tblId);
      return {
        ...p,
        tables: [
          ...filtered,
          {
            id: tblId,
            name: `${packet.objectName}: ${bridgeMetric}(t)`,
            visible: true,
            color: "#38bdf8",
            showLine: true,
            showRegression: false,
            points: pts,
          },
        ],
        settings: {
          ...p.settings,
          viewport2D: {
            xMin: 0,
            xMax: Math.max(2, Math.ceil(pts[pts.length - 1].x * 1.1)),
            yMin: Math.min(-1, ...pts.map((pt) => pt.y)) - 0.5,
            yMax: Math.max(2, ...pts.map((pt) => pt.y)) + 0.5,
          },
        },
      };
    });
    userChoseModeRef.current = true;
    setMode("2d");
    setStatusMsg(`Imported ${pts.length} live samples (${bridgeMetric}(t)) from Physics Lab!`);
    window.setTimeout(() => setStatusMsg(""), 3500);
  };

  // Capture-phase customizable keyboard shortcuts (synced live with /settings)
  useEffect(() => {
    const flash = (msg: string) => {
      setStatusMsg(msg);
      window.setTimeout(() => setStatusMsg(""), 1400);
    };
    const onKey = (e: KeyboardEvent) => {
      const activeSettings = settingsRef.current;
      const binds = activeSettings.shortcuts ?? DEFAULT_SHORTCUT_BINDINGS;

      if (matchesShortcut(e, binds.closeModal) || e.key === "Escape") {
        setSaveModalOpen(false);
        setShortcutsOpen(false);
        setAddMenuOpen(false);
        setMobileSheetOpen(false);
        return;
      }
      if (!activeSettings.keyboardShortcutsEnabled) return;

      if (matchesShortcut(e, binds.save)) {
        e.preventDefault();
        e.stopPropagation();
        handleSave();
        return;
      }
      if (matchesShortcut(e, binds.addExpression)) {
        e.preventDefault();
        e.stopPropagation();
        handleAddExpression();
        flash(`Added expression (${binds.addExpression})`);
        return;
      }

      if (isTypingTarget(e.target)) return;

      if (matchesShortcut(e, binds.selectAll)) {
        e.preventDefault();
        e.stopPropagation();
        handleSelectAll();
      } else if (matchesShortcut(e, binds.copy)) {
        e.preventDefault();
        e.stopPropagation();
        handleCopyExprs();
      } else if (matchesShortcut(e, binds.cut)) {
        e.preventDefault();
        e.stopPropagation();
        handleCutExprs();
      } else if (matchesShortcut(e, binds.paste)) {
        e.preventDefault();
        e.stopPropagation();
        handlePasteExprs();
      } else if (matchesShortcut(e, binds.duplicate)) {
        e.preventDefault();
        e.stopPropagation();
        handleDuplicateExprs();
      } else if (matchesShortcut(e, binds.addMenu)) {
        e.preventDefault();
        e.stopPropagation();
        setAddMenuOpen((v) => !v);
      } else if (matchesShortcut(e, binds.toggleShortcuts)) {
        e.preventDefault();
        e.stopPropagation();
        setShortcutsOpen((v) => !v);
      } else if (matchesShortcut(e, binds.undo)) {
        e.preventDefault();
        e.stopPropagation();
        const prev = historyRef.current.undo(projectRef.current);
        if (prev) {
          setProject(prev);
          flash(`Undo (${binds.undo})`);
        }
      } else if (
        matchesShortcut(e, binds.redo) ||
        (binds.redo === DEFAULT_SHORTCUT_BINDINGS.redo && matchesShortcut(e, "Ctrl+Y"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        const next = historyRef.current.redo(projectRef.current);
        if (next) {
          setProject(next);
          flash(`Redo (${binds.redo})`);
        }
      } else if (matchesShortcut(e, binds.playPause)) {
        e.preventDefault();
        e.stopPropagation();
        setProject((p) => {
          const anyPlaying = p.sliders.some((s) => s.playing);
          flash(`${anyPlaying ? "Paused" : "Playing"} sliders (${binds.playPause})`);
          return { ...p, sliders: p.sliders.map((s) => ({ ...s, playing: !anyPlaying })) };
        });
      } else if (matchesShortcut(e, binds.reset)) {
        e.preventDefault();
        e.stopPropagation();
        setProject((p) => ({
          ...p,
          settings: { ...p.settings, viewport2D: { xMin: -8, xMax: 8, yMin: -5, yMax: 5 }, range3D: 5 },
        }));
        flash(`Reset view (${binds.reset})`);
      } else if (
        (matchesShortcut(e, binds.deleteSelected) ||
          (binds.deleteSelected === DEFAULT_SHORTCUT_BINDINGS.deleteSelected &&
            matchesShortcut(e, "Backspace"))) &&
        getActiveExprIds().length > 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        const delIds = getActiveExprIds();
        handleDeleteExprIds(delIds);
        flash(`Deleted ${delIds.length} expression${delIds.length === 1 ? "" : "s"}`);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    handleSave,
    handleAddExpression,
    handleSelectAll,
    handleCopyExprs,
    handleCutExprs,
    handlePasteExprs,
    handleDuplicateExprs,
    handleDeleteExprIds,
    getActiveExprIds,
  ]);

  const selectedExpr = project.expressions.find((e) => e.id === selectedId) ?? project.expressions[0] ?? null;
  const selectedCompiled = selectedExpr ? compiledMap[selectedExpr.id] : null;
  const symDerivative = useMemo(() => {
    if (!selectedExpr || !selectedCompiled || selectedCompiled.kind !== "explicit_2d") return null;
    return computeSymbolicDerivative(selectedExpr.raw, "x");
  }, [selectedExpr, selectedCompiled]);

  const integralVal = useMemo(() => {
    if (!selectedExpr || !selectedCompiled?.evalScalar || selectedCompiled.kind !== "explicit_2d") return null;
    const evalFn = selectedCompiled.evalScalar;
    return simpsonIntegral((x) => evalFn({ ...scope, x }), -2, 2, 120);
  }, [selectedExpr, selectedCompiled, scope]);

  const roots = useMemo(() => {
    if (!selectedCompiled?.evalScalar || selectedCompiled.kind !== "explicit_2d") return [];
    const evalFn = selectedCompiled.evalScalar;
    return findRoots2D((x) => evalFn({ ...scope, x }), project.settings.viewport2D.xMin, project.settings.viewport2D.xMax, 240);
  }, [selectedCompiled, scope, project.settings.viewport2D.xMin, project.settings.viewport2D.xMax]);

  const intersections = useMemo(() => {
    const exp2d = project.expressions.filter(
      (e) => e.visible && compiledMap[e.id]?.kind === "explicit_2d" && compiledMap[e.id]?.evalScalar
    );
    if (exp2d.length < 2) return [];
    const f = compiledMap[exp2d[0].id].evalScalar!;
    const g = compiledMap[exp2d[1].id].evalScalar!;
    return findIntersections2D(
      (x) => f({ ...scope, x }),
      (x) => g({ ...scope, x }),
      project.settings.viewport2D.xMin,
      project.settings.viewport2D.xMax
    );
  }, [project.expressions, compiledMap, scope, project.settings.viewport2D.xMin, project.settings.viewport2D.xMax]);

  const renderExpressionsBody = () => (
    <div className="space-y-3 p-2.5 text-xs">
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => handleAddExpression()}
          className="flex-1 py-1.5 px-2.5 rounded-md bg-[var(--accent)] text-slate-950 font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" /> Expression
        </button>
        <button
          type="button"
          onClick={() => setAddMenuOpen(true)}
          className="py-1.5 px-2 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-[10.5px] font-mono cursor-pointer"
          title="Quick Add Menu (Shift+A)"
        >
          ⇧A
        </button>
        <button
          type="button"
          onClick={() =>
            updateProject((p) => ({
              ...p,
              tables: [
                ...p.tables,
                {
                  id: `tbl_${Date.now()}`,
                  name: `Table ${p.tables.length + 1}`,
                  visible: true,
                  color: "#eab308",
                  showLine: false,
                  showRegression: true,
                  points: [
                    { x: 0, y: 0 },
                    { x: 1, y: 1.2 },
                    { x: 2, y: 2.1 },
                    { x: 3, y: 3.3 },
                  ],
                },
              ],
            }))
          }
          className="py-1.5 px-2 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] flex items-center gap-1 cursor-pointer"
          title="Add data table"
        >
          <Table2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Blender-style selection & clipboard actions */}
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="sm" onClick={handleSelectAll} className="h-7 px-2" title="Select All (Ctrl+A)">
          All
        </Button>
        <Button variant="secondary" size="icon-sm" onClick={handleDuplicateExprs} title="Duplicate (Shift+D)" aria-label="Duplicate selected expressions">
          <CopyPlus className="w-3.5 h-3.5" />
        </Button>
        <Button variant="secondary" size="icon-sm" onClick={handleCopyExprs} title="Copy (Ctrl+C)" aria-label="Copy selected expressions">
          <Copy className="w-3.5 h-3.5" />
        </Button>
        <Button variant="secondary" size="icon-sm" onClick={handleCutExprs} title="Cut (Ctrl+X)" aria-label="Cut selected expressions">
          <Scissors className="w-3.5 h-3.5" />
        </Button>
        <Button variant="secondary" size="icon-sm" onClick={handlePasteExprs} title="Paste (Ctrl+V)" aria-label="Paste expressions">
          <ClipboardPaste className="w-3.5 h-3.5" />
        </Button>
        {selectedIds.length > 1 && (
          <span className="ml-auto text-[10px] font-mono text-[var(--accent)]">{selectedIds.length} sel</span>
        )}
      </div>

      {/* Expression List */}
      <div className="space-y-2">
        {project.expressions.map((expr) => {
          const c = compiledMap[expr.id];
          const isSel = selectedIds.includes(expr.id) || selectedExpr?.id === expr.id;
          return (
            <div
              key={expr.id}
              onClick={(e) => {
                if (e.shiftKey) {
                  setSelectedIds((prev) =>
                    prev.includes(expr.id) ? prev.filter((id) => id !== expr.id) : [...prev, expr.id]
                  );
                  setSelectedId(expr.id);
                } else {
                  setSelectedIds([expr.id]);
                  setSelectedId(expr.id);
                }
              }}
              className={`rounded-lg border p-2 space-y-1.5 transition cursor-pointer ${
                isSel
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--fg-muted)]/40"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="color"
                    value={expr.color}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateProject((p) => ({
                        ...p,
                        expressions: p.expressions.map((x) => (x.id === expr.id ? { ...x, color: e.target.value } : x)),
                      }))
                    }
                    className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent shrink-0"
                    aria-label="Graph color"
                  />
                  <span className="text-[10px] font-mono uppercase px-1 rounded bg-[var(--panel)] border border-[var(--border)] text-[var(--fg-muted)]">
                    {c?.kind?.replace("_", " ") || "expr"}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateProject((p) => ({
                        ...p,
                        expressions: p.expressions.map((x) => (x.id === expr.id ? { ...x, visible: !x.visible } : x)),
                      }));
                    }}
                    className="p-1 rounded hover:bg-[var(--panel)] cursor-pointer"
                    title="Toggle visibility"
                  >
                    {expr.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-50" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const copy = { ...expr, id: `ex_${Date.now()}`, label: `${expr.label} (Copy)` };
                      updateProject((p) => syncSliders({ ...p, expressions: [...p.expressions, copy] }));
                      setSelectedIds([copy.id]);
                      setSelectedId(copy.id);
                    }}
                    className="p-1 rounded hover:bg-[var(--panel)] cursor-pointer"
                    title="Duplicate (Shift+D)"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteExprIds([expr.id]);
                    }}
                    className="p-1 rounded text-red-400 hover:bg-red-500/10 cursor-pointer"
                    title="Delete (also removes unused sliders)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={expr.raw}
                onChange={(e) => {
                  const val = e.target.value;
                  updateProject(
                    (p) => syncSliders({ ...p, expressions: p.expressions.map((x) => (x.id === expr.id ? { ...x, raw: val } : x)) }),
                    false
                  );
                }}
                placeholder="e.g. z = sin(x)*cos(y) or y = a*x^2"
                className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--bg)] font-mono text-[11.5px] focus:outline-none focus:border-[var(--accent)]"
              />

              {c?.error ? (
                <div className="text-[10px] text-red-400 font-mono">{c.error}</div>
              ) : c?.latex ? (
                <div className="text-[11px] text-[var(--fg-muted)] overflow-x-auto px-0.5">
                  <InlineTex latex={c.latex} />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Auto-Detected Interactive Sliders */}
      {project.sliders.length > 0 && (
        <div className="pt-2 border-t border-[var(--border)] space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" /> Parameters &amp; Animation
          </div>
          {project.sliders.map((sl) => (
            <div key={sl.name} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() =>
                    updateProject((p) => ({
                      ...p,
                      sliders: p.sliders.map((s) => (s.name === sl.name ? { ...s, playing: !s.playing } : s)),
                    }), false)
                  }
                  className="inline-flex items-center gap-1 text-[var(--accent)] cursor-pointer font-bold"
                >
                  {sl.playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {sl.name} = {sl.value.toFixed(2)}
                </button>
                <span className="text-[10px] text-[var(--fg-muted)]">
                  [{sl.min}, {sl.max}]
                </span>
              </div>
              <input
                type="range"
                className="lab-slider"
                min={sl.min}
                max={sl.max}
                step={sl.step}
                value={sl.value}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  updateProject(
                    (p) => ({ ...p, sliders: p.sliders.map((s) => (s.name === sl.name ? { ...s, value: val } : s)) }),
                    false
                  );
                }}
              />
            </div>
          ))}
        </div>
      )}

      {/* Data Tables */}
      {project.tables.map((tbl) => {
        const reg = linearRegression(tbl);
        return (
          <div key={tbl.id} className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[11px] truncate">{tbl.name}</span>
              <span className="text-[10px] font-mono text-[var(--fg-muted)]">{tbl.points.length} pts</span>
            </div>
            {reg && (
              <div className="text-[10px] font-mono text-[var(--accent)]">
                Fit: y = {reg.slope.toFixed(2)}x + {reg.intercept.toFixed(2)} (R²={reg.rSquared.toFixed(3)})
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col h-[100dvh] w-screen overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* Row 1: Clean Non-Overlapping Top Bar */}
      <header className="h-12 shrink-0 px-2 sm:px-3.5 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)] z-30">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <Link href="/" className="flex items-center gap-1.5 shrink-0 hover:opacity-85">
            <div className="w-7 h-7 rounded-md overflow-hidden bg-white border border-[var(--border)] shrink-0">
              <Image src="/logo.png" alt="Physiqute" width={28} height={28} className="w-full h-full object-contain" priority />
            </div>
            <span className="hidden sm:inline font-bold text-sm">Physiqute</span>
          </Link>
          <span className="text-[var(--border)] hidden sm:inline">/</span>
          <span className="hidden md:inline text-xs font-semibold text-[var(--accent)]">Graphing Studio</span>

          {/* Mode Toggle */}
          <div className="flex items-center p-0.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[11px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => {
                userChoseModeRef.current = true;
                setMode("3d");
              }}
              className={`px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                mode === "3d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              <Box className="w-3 h-3" /> 3D
            </button>
            <button
              type="button"
              onClick={() => {
                userChoseModeRef.current = true;
                setMode("2d");
              }}
              className={`px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                mode === "2d" ? "bg-[var(--accent)] text-slate-950" : "text-[var(--fg-muted)]"
              }`}
            >
              <LineChart className="w-3 h-3" /> 2D
            </button>
          </div>

          <select
            value={project.id}
            onChange={(e) => {
              const found = presets.find((p) => p.id === e.target.value);
              if (found) {
                setProject(JSON.parse(JSON.stringify(found)) as GraphProject);
                setSelectedId(found.expressions[0]?.id ?? null);
              }
            }}
            aria-label="Graph preset selector"
            className="hidden md:block max-w-[210px] text-xs px-2 h-8 rounded border border-[var(--border)] bg-[var(--panel-alt)] cursor-pointer"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {statusMsg && (
            <span className="hidden xl:inline text-[11px] font-mono text-[var(--accent)] mr-1">{statusMsg}</span>
          )}
          <div className="hidden md:flex items-center gap-1">
            <Button variant="secondary" size="icon-sm" onClick={() => { const p = historyRef.current.undo(project); if (p) setProject(p); }} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="icon-sm" onClick={() => { const p = historyRef.current.redo(project); if (p) setProject(p); }} title="Redo (Ctrl+Y)" aria-label="Redo">
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="icon-sm" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              <Keyboard className="w-3.5 h-3.5" />
            </Button>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSavedList(listGraphProjects());
              setSaveModalOpen(true);
            }}
            className="hidden md:inline-flex"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </Button>
          <Link
            href="/settings"
            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:border-[var(--accent)]/60"
            title="App settings"
            aria-label="App settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </Link>
          <Button variant="secondary" size="icon-sm" onClick={toggleDarkMode} title="Toggle theme" aria-label="Toggle theme">
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </Button>
          <Link
            href="/"
            className="hidden md:inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-[11px] font-medium"
          >
            ← Physics Lab
          </Link>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

      {/* Mobile Row 2: Dedicated non-colliding Preset + Save + Lab Bar */}
      <div className="md:hidden shrink-0 px-2 py-1.5 bg-[var(--panel)] border-b border-[var(--border)] flex items-center gap-1.5 z-20">
        <select
          value={project.id}
          onChange={(e) => {
            const found = presets.find((p) => p.id === e.target.value);
            if (found) {
              setProject(JSON.parse(JSON.stringify(found)) as GraphProject);
              setSelectedId(found.expressions[0]?.id ?? null);
            }
          }}
          aria-label="Graph preset selector"
          className="flex-1 min-w-0 h-8 text-xs px-2 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)]"
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setSavedList(listGraphProjects());
            setSaveModalOpen(true);
          }}
          className="shrink-0 h-8 px-2"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden xs:inline">Save</span>
        </Button>
        <Link
          href="/"
          className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg)] text-[11px] font-medium shrink-0"
        >
          Lab
        </Link>
      </div>

      {/* Main Responsive Workspace */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Desktop Left Expression Panel (Resizable) */}
        {leftOpen && (
          <>
            <aside
              style={{ width: `${leftWidth}px` }}
              className="hidden md:flex shrink-0 flex-col bg-[var(--panel)] border-r border-[var(--border)] overflow-y-auto"
            >
              <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Expressions</span>
                <button type="button" onClick={() => setLeftOpen(false)} className="text-[10px] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer">Hide</button>
              </div>
              {renderExpressionsBody()}
            </aside>
            <ResizeHandle
              direction="horizontal"
              onResize={(delta) => setLeftWidth((w) => Math.min(440, Math.max(240, w + delta)))}
              className="hidden md:block"
            />
          </>
        )}

        {/* Center Graph Viewport */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
          {!leftOpen && (
            <button
              type="button"
              onClick={() => setLeftOpen(true)}
              className="hidden md:flex absolute top-2.5 left-2.5 z-10 px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel)]/85 text-xs items-center gap-1 cursor-pointer"
            >
              Expressions
            </button>
          )}
          {!rightOpen && (
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              className="hidden lg:flex absolute top-2.5 right-2.5 z-10 px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel)]/85 text-xs items-center gap-1 cursor-pointer"
            >
              Inspector
            </button>
          )}

          <div className="flex-1 min-h-0">
            {mode === "3d" ? (
              <GraphCanvas3D
                expressions={project.expressions}
                compiledMap={compiledMap}
                scope={scope}
                settings={project.settings}
                darkMode={darkMode}
              />
            ) : (
              <GraphCanvas2D
                expressions={project.expressions}
                compiledMap={compiledMap}
                scope={scope}
                tables={project.tables}
                settings={project.settings}
                darkMode={darkMode}
                onViewportChange={(vp) =>
                  setProject((p) => ({ ...p, settings: { ...p.settings, viewport2D: vp } }))
                }
              />
            )}
          </div>

          {/* Mobile Expandable Bottom Sheet for Expressions & Sliders */}
          <div className="md:hidden shrink-0 bg-[var(--panel)] border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setMobileSheetOpen((v) => !v)}
              className="w-full h-10 px-3 flex items-center justify-between text-xs font-semibold cursor-pointer"
            >
              <span>Expressions &amp; Sliders ({project.expressions.length})</span>
              {mobileSheetOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
            {mobileSheetOpen && (
              <div className="max-h-[46dvh] overflow-y-auto border-t border-[var(--border)]">
                {renderExpressionsBody()}
              </div>
            )}
          </div>
        </main>

        {/* Desktop Right Inspector & Scientific Analysis (Resizable) */}
        {rightOpen && (
          <>
            <ResizeHandle
              direction="horizontal"
              onResize={(delta) => setRightWidth((w) => Math.min(400, Math.max(220, w - delta)))}
              className="hidden lg:block"
            />
            <aside
              style={{ width: `${rightWidth}px` }}
              className="hidden lg:flex shrink-0 flex-col bg-[var(--panel)] border-l border-[var(--border)] overflow-y-auto text-xs"
            >
            <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Analysis &amp; View</span>
              <button type="button" onClick={() => setRightOpen(false)} className="text-[10px] text-[var(--fg-muted)] cursor-pointer">Hide</button>
            </div>

            <div className="p-3 space-y-4">
              {/* View toggles */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Display</div>
                <div className="flex flex-wrap gap-2">
                  {(["showGrid", "showAxes", "showLabels"] as const).map((k) => (
                    <label key={k} className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={project.settings[k]}
                        onChange={(e) => setProject((p) => ({ ...p, settings: { ...p.settings, [k]: e.target.checked } }))}
                      />
                      {k.replace("show", "")}
                    </label>
                  ))}
                </div>
                {mode === "3d" && (
                  <div className="pt-1 space-y-1.5">
                    <label className="text-[10px] text-[var(--fg-muted)] block">Surface Palette</label>
                    <select
                      value={project.settings.surfacePalette}
                      onChange={(e) =>
                        setProject((p) => ({
                          ...p,
                          settings: { ...p.settings, surfacePalette: e.target.value as GraphProject["settings"]["surfacePalette"] },
                        }))
                      }
                      className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg)]"
                    >
                      <option value="prism">Prism Rainbow</option>
                      <option value="viridis">Viridis Scientific</option>
                      <option value="thermal">Thermal Map</option>
                      <option value="solid">Solid Color</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Selected Expression Options */}
              {selectedExpr && (
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Selected Style</div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--fg-muted)]">Opacity</span>
                    <span className="font-mono">{selectedExpr.opacity.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    className="lab-slider"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={selectedExpr.opacity}
                    onChange={(e) =>
                      updateProject(
                        (p) => ({
                          ...p,
                          expressions: p.expressions.map((x) =>
                            x.id === selectedExpr.id ? { ...x, opacity: parseFloat(e.target.value) } : x
                          ),
                        }),
                        false
                      )
                    }
                  />
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedExpr.wireframe}
                      onChange={(e) =>
                        updateProject((p) => ({
                          ...p,
                          expressions: p.expressions.map((x) =>
                            x.id === selectedExpr.id ? { ...x, wireframe: e.target.checked } : x
                          ),
                        }))
                      }
                    />
                    Wireframe (3D)
                  </label>
                </div>
              )}

              {/* Scientific Analysis */}
              <div className="pt-2 border-t border-[var(--border)] space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">Calculus &amp; Roots</div>
                {symDerivative ? (
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)] overflow-x-auto">
                    <div className="text-[10px] text-[var(--fg-muted)]">Symbolic d/dx (exact)</div>
                    <InlineTex latex={symDerivative.latex} />
                  </div>
                ) : (
                  <div className="text-[10.5px] text-[var(--fg-muted)]">Select an explicit 2D function `y = f(x)` for derivative, integral &amp; roots.</div>
                )}
                {integralVal !== null && Number.isFinite(integralVal) && (
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)] font-mono">
                    <span className="text-[10px] text-[var(--fg-muted)] block">∫₋₂² f(x) dx (Simpson numerical)</span>
                    {integralVal.toFixed(4)}
                  </div>
                )}
                {roots.length > 0 && (
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)] font-mono text-[10.5px]">
                    <span className="text-[10px] text-[var(--fg-muted)] block">Roots (x-intercepts)</span>
                    {roots.slice(0, 6).map((r) => r.toFixed(2)).join(", ")}
                  </div>
                )}
                {intersections.length > 0 && (
                  <div className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)] font-mono text-[10.5px]">
                    <span className="text-[10px] text-[var(--fg-muted)] block">Intersections</span>
                    {intersections.slice(0, 4).map((pt) => `(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`).join(" ")}
                  </div>
                )}
              </div>

              {/* Physics Lab Bridge */}
              <div className="pt-2 border-t border-[var(--border)] space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                  <Activity className="w-3 h-3" /> Physics Lab Bridge
                </div>
                <select
                  value={bridgeMetric}
                  onChange={(e) => setBridgeMetric(e.target.value as typeof bridgeMetric)}
                  className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg)]"
                >
                  <option value="y">Position y(t)</option>
                  <option value="speed">Speed |v|(t)</option>
                  <option value="accel">Acceleration |a|(t)</option>
                  <option value="ke">Kinetic Energy KE(t)</option>
                  <option value="pe">Potential Energy PE(t)</option>
                  <option value="totalE">Total Energy E(t)</option>
                </select>
                <button
                  type="button"
                  onClick={handleImportPhysicsTelemetry}
                  className="w-full py-1.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold cursor-pointer hover:bg-emerald-500/30"
                >
                  Plot Live Sim Data
                </button>
              </div>
            </div>
          </aside>
          </>
        )}
      </div>

      {/* Save / Load / Import / Export Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm">Graph Projects</h2>
              <button type="button" onClick={() => setSaveModalOpen(false)} className="cursor-pointer">✕</button>
            </div>
            <input
              type="text"
              value={project.name}
              onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--bg)]"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleSave} className="px-3 py-1.5 rounded bg-[var(--accent)] text-slate-950 font-semibold cursor-pointer">Save Local</button>
              <button
                type="button"
                onClick={() => triggerFileDownload(JSON.stringify(project, null, 2), `${project.name.replace(/\W+/g, "_")}.graph.json`, "application/json")}
                className="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} className="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import
              </button>
              <button type="button" onClick={() => setProject((p) => ({ ...p, settings: { ...p.settings, viewport2D: { xMin: -8, xMax: 8, yMin: -5, yMax: 5 }, range3D: 5 } }))} className="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--panel-alt)] flex items-center gap-1 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" /> Reset View
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    try {
                      const imported = validateGraphProjectJson(JSON.parse(String(reader.result)));
                      setProject(imported);
                      setSaveModalOpen(false);
                    } catch (err) {
                      setStatusMsg(err instanceof Error ? err.message : "Invalid file");
                    }
                  };
                  reader.readAsText(file);
                }}
              />
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pt-2 border-t border-[var(--border)]">
              {savedList.length === 0 ? (
                <div className="text-[var(--fg-muted)]">No saved graphs yet.</div>
              ) : (
                savedList.map((rec) => (
                  <div key={rec.id} className="p-2 rounded bg-[var(--panel-alt)] border border-[var(--border)] flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{rec.name}</span>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => { setProject(rec.project); setSaveModalOpen(false); }} className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer">Load</button>
                      <button type="button" onClick={() => { deleteGraphProject(rec.id); setSavedList(listGraphProjects()); }} className="px-2 py-0.5 rounded text-red-400 cursor-pointer">Del</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {addMenuOpen && (
        <AddMenuModal
          title="Add Graph Expression"
          items={
            [
              { id: "ex_sin", group: "2D Functions", label: "Animated Sine Wave", description: "y = a * sin(b * x + phase)", onAdd: () => handleAddExpression("y = a * sin(b * x + p)", "Wave") },
              { id: "ex_quad", group: "2D Functions", label: "Quadratic Parabola", description: "y = a * x^2 + b * x + c", onAdd: () => handleAddExpression("y = a * x^2 + b * x + c", "Parabola") },
              { id: "ex_polar", group: "2D Polar & Implicit", label: "Polar Rose Curve", description: "r = a * cos(k * theta)", onAdd: () => handleAddExpression("r = a * cos(3 * theta)", "Polar Rose") },
              { id: "ex_circle", group: "2D Polar & Implicit", label: "Implicit Circle", description: "x^2 + y^2 = r0^2", onAdd: () => handleAddExpression("x^2 + y^2 = 9", "Circle") },
              { id: "ex_ineq", group: "2D Polar & Implicit", label: "Inequality Region", description: "y <= sin(x)", onAdd: () => handleAddExpression("y <= sin(x)", "Inequality") },
              { id: "ex_surf", group: "3D Surfaces & Fields", label: "Ripple Surface", description: "z = a * sin(sqrt(x^2 + y^2))", onAdd: () => handleAddExpression("z = a * sin(sqrt(x^2 + y^2))", "Ripple") },
              { id: "ex_helix", group: "3D Surfaces & Fields", label: "Parametric 3D Helix", description: "(cos(t), sin(t), t/3)", onAdd: () => handleAddExpression("(cos(t), sin(t), t/3)", "Helix") },
              { id: "ex_sphere", group: "3D Surfaces & Fields", label: "Implicit Sphere", description: "x^2 + y^2 + z^2 = 4", onAdd: () => handleAddExpression("x^2 + y^2 + z^2 = 4", "Sphere") },
              { id: "ex_vf3", group: "3D Surfaces & Fields", label: "3D Vector Field", description: "F(x,y,z) = (-y, x, 0.3*z)", onAdd: () => handleAddExpression("F(x,y,z) = (-y, x, 0.3*z)", "Vector Field") },
              {
                id: "ex_tbl",
                group: "Data",
                label: "Data Table + Linear Fit",
                description: "Editable scatter points with OLS regression",
                onAdd: () =>
                  updateProject((p) => ({
                    ...p,
                    tables: [
                      ...p.tables,
                      {
                        id: `tbl_${Date.now()}`,
                        name: `Table ${p.tables.length + 1}`,
                        visible: true,
                        color: "#eab308",
                        showLine: false,
                        showRegression: true,
                        points: [
                          { x: 0, y: 0 },
                          { x: 1, y: 1.2 },
                          { x: 2, y: 2.1 },
                          { x: 3, y: 3.3 },
                        ],
                      },
                    ],
                  })),
              },
            ] satisfies AddMenuItem[]
          }
          onClose={() => setAddMenuOpen(false)}
        />
      )}
      {statusMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 py-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--panel)]/95 text-[var(--accent)] shadow-lg font-mono text-[11px] font-semibold backdrop-blur-sm"
        >
          {statusMsg}
        </div>
      )}
    </div>
  );
}
