"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  evaluateLiquid,
  evaluateSolid,
  evaluateSpring,
  SHAPE_TOOLS,
  type LiquidConfig,
  type PhysicsStateMode,
  type SolidConfig,
  type SpringConfig,
} from "@/lib/physics";
import {
  MenuIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  ShapeIcon,
  SlidersIcon,
  StepIcon,
} from "@/components/Icons";
import { SimulationCanvas } from "@/components/SimulationCanvas";

const SIM_DURATION: Record<PhysicsStateMode, number> = {
  solid: 3.0,
  spring: 8.0,
  liquid: 6.0,
};

function SliderField({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--fg-muted)] font-medium">{label}</span>
        <span className="font-mono text-[var(--fg)] font-semibold">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)} {unit}
        </span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function PhysiquteStudio() {
  const [darkMode, setDarkMode] = useState(true);
  const [mode, setMode] = useState<PhysicsStateMode>("solid");
  const [activeShape, setActiveShape] = useState("block");
  const [exprTab, setExprTab] = useState<"equations" | "derivation" | "values">("equations");

  // Responsive mobile drawers
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);

  // Playback state
  const [playing, setPlaying] = useState(true);
  const [simTime, setSimTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  // Mode configs
  const [solidCfg, setSolidCfg] = useState<SolidConfig>({
    mass: 2.0,
    angleDeg: 30,
    muStatic: 0.25,
    muKinetic: 0.2,
    gravity: 9.81,
    rampLength: 4.0,
    shapeKind: "block",
  });

  const [springCfg, setSpringCfg] = useState<SpringConfig>({
    mass: 2.0,
    stiffness: 18,
    damping: 0.8,
    initialDisp: 1.0,
    gravity: 9.81,
  });

  const [liquidCfg, setLiquidCfg] = useState<LiquidConfig>({
    mass: 4.0,
    volume: 0.008,
    fluidDensity: 1000,
    drag: 8,
    gravity: 9.81,
    fluidName: "Water",
  });

  // Sync theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const maxT = SIM_DURATION[mode];

  // Smooth animation loop
  const lastFrameRef = useRef<number | null>(null);
  useEffect(() => {
    if (!playing) {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (now: number) => {
      if (lastFrameRef.current !== null) {
        const dt = Math.min(0.05, (now - lastFrameRef.current) / 1000) * speed;
        setSimTime((prev) => {
          const next = prev + dt;
          return next >= maxT ? 0 : next;
        });
      }
      lastFrameRef.current = now;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, maxT]);

  const snapshot = useMemo(() => {
    if (mode === "solid") return evaluateSolid(solidCfg, simTime);
    if (mode === "spring") return evaluateSpring(springCfg, simTime);
    return evaluateLiquid(liquidCfg, simTime);
  }, [mode, solidCfg, springCfg, liquidCfg, simTime]);

  const switchMode = (nextMode: PhysicsStateMode) => {
    setMode(nextMode);
    setSimTime(0);
    setPlaying(true);
  };

  const handleSelectShape = (id: string, targetMode: PhysicsStateMode) => {
    setActiveShape(id);
    if (id === "sphere") {
      setSolidCfg((c) => ({ ...c, shapeKind: "sphere" }));
    } else if (id === "block" || id === "plane") {
      setSolidCfg((c) => ({ ...c, shapeKind: "block" }));
    }
    if (targetMode !== mode) switchMode(targetMode);
    setLeftOpen(false);
  };

  const categories = ["Mechanics", "Elastic", "Fluid", "EM & Optics"] as const;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* Top Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-2 bg-[var(--panel)] border-b border-[var(--border)] z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)]"
            aria-label="Toggle shapes panel"
          >
            <MenuIcon />
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg overflow-hidden bg-white shrink-0 border border-[var(--border)] shadow-sm">
              <Image
                src="/logo.jpg"
                alt="Physiqute prism logo"
                width={36}
                height={36}
                className="w-full h-full object-contain"
                priority
              />
            </div>
            <div className="leading-tight min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold tracking-tight text-sm sm:text-base">
                  Physiqute
                </span>
                <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border)]">
                  Studio v0.1
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-[var(--fg-muted)] truncate">
                {mode === "solid"
                  ? "Inclined Plane & Friction Lab"
                  : mode === "spring"
                    ? "Damped Spring Oscillator"
                    : "Fluid Buoyancy Tank"}
              </p>
            </div>
          </div>
        </div>

        {/* Center Status Chip */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--panel-alt)] border border-[var(--border)] text-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[var(--fg-muted)]">Preview Solver · Client-side</span>
          <span className="text-[var(--border)]">|</span>
          <span className="font-mono text-[var(--fg)]">{snapshot.statusLabel}</span>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] hover:border-[var(--accent)] text-xs font-medium cursor-pointer"
            title="Toggle light/dark theme"
          >
            {darkMode ? "☀ Light" : "🌙 Dark"}
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="lg:hidden px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--panel-alt)] text-xs flex items-center gap-1"
            aria-label="Toggle properties panel"
          >
            <SlidersIcon />
            <span className="hidden sm:inline">Config</span>
          </button>
        </div>
      </header>
      <div className="prism-bar shrink-0" />

      {/* Main UI.drawio Grid: Full-height Left Shapes | (Center Render + Right Config) over Bottom Expressions */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Mobile Backdrop */}
        {(leftOpen || rightOpen) && (
          <div
            className="lg:hidden fixed inset-0 bg-black/50 z-20"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
          />
        )}

        {/* LEFT PANEL: Shapes and more for physics rendering (full height) */}
        <aside
          className={`${
            leftOpen ? "translate-x-0" : "-translate-x-full"
          } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 left-0 z-30 w-56 shrink-0 bg-[var(--panel)] border-r border-[var(--border)] flex flex-col overflow-y-auto pt-14 lg:pt-0`}
        >
          <div className="px-3 py-2.5 border-b border-[var(--border)]">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Shapes &amp; Objects
            </h2>
            <p className="text-[11px] text-[var(--fg-muted)] mt-0.5">
              Click to load or inspect
            </p>
          </div>

          <div className="p-2.5 space-y-4 flex-1">
            {categories.map((cat) => {
              const items = SHAPE_TOOLS.filter((s) => s.category === cat);
              return (
                <div key={cat}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--fg-muted)] px-1.5 mb-1.5">
                    {cat}
                  </div>
                  <div className="space-y-1">
                    {items.map((tool) => {
                      const active = activeShape === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() =>
                            tool.availableInPreview &&
                            handleSelectShape(tool.id, tool.mode)
                          }
                          disabled={!tool.availableInPreview}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border flex items-start gap-2.5 transition ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]"
                              : tool.availableInPreview
                                ? "border-transparent hover:bg-[var(--panel-alt)] hover:border-[var(--border)] text-[var(--fg)] cursor-pointer"
                                : "border-transparent opacity-45 cursor-not-allowed text-[var(--fg-muted)]"
                          }`}
                        >
                          <span className={active ? "text-[var(--accent)] mt-0.5" : "mt-0.5"}>
                            <ShapeIcon id={tool.id} className="w-4 h-4" />
                          </span>
                          <span className="min-w-0 leading-tight">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              {tool.label}
                              {!tool.availableInPreview && (
                                <span className="text-[9px] px-1 rounded bg-[var(--panel-alt)] border border-[var(--border)]">
                                  Soon
                                </span>
                              )}
                            </span>
                            <span className="block text-[10px] text-[var(--fg-muted)] mt-0.5">
                              {tool.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* RIGHT COLUMN: (Center Render + Right Config) above Bottom Expressions */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Upper Workspace Row */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* CENTER: Render / Simulation Area */}
            <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--canvas-bg)] relative overflow-hidden">
              {/* Floating Canvas Overlay Controls */}
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none z-10">
                <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap">
                  {[
                    { label: "Grid", val: showGrid, set: setShowGrid },
                    { label: "Vectors", val: showVectors, set: setShowVectors },
                    { label: "Labels", val: showLabels, set: setShowLabels },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => opt.set((v) => !v)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border backdrop-blur-sm cursor-pointer ${
                        opt.val
                          ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                          : "bg-[var(--panel)]/80 border-[var(--border)] text-[var(--fg-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 pointer-events-auto bg-[var(--panel)]/85 border border-[var(--border)] rounded-md p-0.5 backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(1)))}
                    className="w-6 h-6 text-xs rounded hover:bg-[var(--panel-alt)] cursor-pointer"
                    aria-label="Zoom out"
                  >
                    −
                  </button>
                  <span className="text-[11px] font-mono px-1 text-[var(--fg-muted)]">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(1)))}
                    className="w-6 h-6 text-xs rounded hover:bg-[var(--panel-alt)] cursor-pointer"
                    aria-label="Zoom in"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* SVG Physics Canvas */}
              <div className="flex-1 min-h-0">
                <SimulationCanvas
                  mode={mode}
                  solidCfg={solidCfg}
                  springCfg={springCfg}
                  liquidCfg={liquidCfg}
                  snapshot={snapshot}
                  showGrid={showGrid}
                  showVectors={showVectors}
                  showLabels={showLabels}
                  zoom={zoom}
                />
              </div>

              {/* Playback Bar */}
              <div className="shrink-0 px-3 py-2 bg-[var(--panel)] border-t border-[var(--border)] flex items-center gap-2.5 flex-wrap">
                <div className="flex items-center gap-1">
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
                    onClick={() => {
                      setPlaying(false);
                      setSimTime((t) => (t + 0.1 > maxT ? 0 : t + 0.1));
                    }}
                    className="h-8 w-8 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center justify-center cursor-pointer"
                    title="Step forward (+0.1s)"
                    aria-label="Step forward"
                  >
                    <StepIcon />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimTime(0)}
                    className="h-8 w-8 rounded-md border border-[var(--border)] hover:bg-[var(--panel-alt)] flex items-center justify-center cursor-pointer"
                    title="Reset simulation"
                    aria-label="Reset simulation"
                  >
                    <ResetIcon />
                  </button>
                </div>

                {/* Scrubber */}
                <div className="flex-1 min-w-[120px] flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[var(--fg-muted)] w-11">
                    {simTime.toFixed(2)}s
                  </span>
                  <input
                    type="range"
                    className="lab-slider flex-1"
                    min={0}
                    max={maxT}
                    step={0.01}
                    value={simTime}
                    onChange={(e) => {
                      setPlaying(false);
                      setSimTime(parseFloat(e.target.value));
                    }}
                  />
                  <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                    {maxT.toFixed(1)}s
                  </span>
                </div>

                {/* Speed */}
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

            {/* RIGHT PANEL: States (Solid / Spring / Liquid) & Configurations */}
            <aside
              className={`${
                rightOpen ? "translate-x-0" : "translate-x-full"
              } lg:translate-x-0 transition-transform duration-200 fixed lg:static inset-y-0 right-0 z-30 w-68 shrink-0 bg-[var(--panel)] border-l border-[var(--border)] flex flex-col overflow-y-auto pt-14 lg:pt-0`}
            >
              <div className="px-3 py-2.5 border-b border-[var(--border)]">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  State &amp; Configuration
                </h2>
                {/* State Tabs matching UI.drawio */}
                <div className="grid grid-cols-3 gap-1 mt-2 p-1 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                  {(["solid", "spring", "liquid"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => switchMode(m)}
                      className={`py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer transition ${
                        mode === m
                          ? "bg-[var(--accent)] text-slate-950 shadow-sm"
                          : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 space-y-4 flex-1">
                {mode === "solid" && (
                  <>
                    <SliderField
                      label="Mass (m)"
                      value={solidCfg.mass}
                      min={0.5}
                      max={10}
                      step={0.5}
                      unit="kg"
                      onChange={(mass) => setSolidCfg((c) => ({ ...c, mass }))}
                    />
                    <SliderField
                      label="Incline Angle (θ)"
                      value={solidCfg.angleDeg}
                      min={5}
                      max={65}
                      step={1}
                      unit="°"
                      onChange={(angleDeg) => setSolidCfg((c) => ({ ...c, angleDeg }))}
                    />
                    <SliderField
                      label="Static Friction (μₛ)"
                      value={solidCfg.muStatic}
                      min={0}
                      max={1}
                      step={0.05}
                      unit=""
                      onChange={(muStatic) => setSolidCfg((c) => ({ ...c, muStatic }))}
                    />
                    <SliderField
                      label="Kinetic Friction (μₖ)"
                      value={solidCfg.muKinetic}
                      min={0}
                      max={0.9}
                      step={0.05}
                      unit=""
                      onChange={(muKinetic) => setSolidCfg((c) => ({ ...c, muKinetic }))}
                    />
                    <SliderField
                      label="Gravity (g)"
                      value={solidCfg.gravity}
                      min={1.6}
                      max={20}
                      step={0.01}
                      unit="m/s²"
                      onChange={(gravity) => setSolidCfg((c) => ({ ...c, gravity }))}
                    />
                  </>
                )}

                {mode === "spring" && (
                  <>
                    <SliderField
                      label="Mass (m)"
                      value={springCfg.mass}
                      min={0.5}
                      max={10}
                      step={0.5}
                      unit="kg"
                      onChange={(mass) => setSpringCfg((c) => ({ ...c, mass }))}
                    />
                    <SliderField
                      label="Spring Constant (k)"
                      value={springCfg.stiffness}
                      min={2}
                      max={60}
                      step={1}
                      unit="N/m"
                      onChange={(stiffness) => setSpringCfg((c) => ({ ...c, stiffness }))}
                    />
                    <SliderField
                      label="Damping (c)"
                      value={springCfg.damping}
                      min={0}
                      max={15}
                      step={0.2}
                      unit="N·s/m"
                      onChange={(damping) => setSpringCfg((c) => ({ ...c, damping }))}
                    />
                    <SliderField
                      label="Initial Displacement (x₀)"
                      value={springCfg.initialDisp}
                      min={-1.5}
                      max={1.5}
                      step={0.1}
                      unit="m"
                      onChange={(initialDisp) => {
                        setSpringCfg((c) => ({ ...c, initialDisp }));
                        setSimTime(0);
                      }}
                    />
                  </>
                )}

                {mode === "liquid" && (
                  <>
                    <div className="space-y-1.5">
                      <span className="text-xs text-[var(--fg-muted)] font-medium">
                        Fluid Preset
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { name: "Water" as const, density: 1000, drag: 8 },
                          { name: "Oil" as const, density: 850, drag: 12 },
                          { name: "Honey" as const, density: 1420, drag: 28 },
                        ].map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() =>
                              setLiquidCfg((c) => ({
                                ...c,
                                fluidName: p.name,
                                fluidDensity: p.density,
                                drag: p.drag,
                              }))
                            }
                            className={`py-1 rounded text-[11px] font-medium border cursor-pointer ${
                              liquidCfg.fluidName === p.name
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                : "border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)]"
                            }`}
                          >
                            {p.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SliderField
                      label="Object Mass (m)"
                      value={liquidCfg.mass}
                      min={1}
                      max={15}
                      step={0.5}
                      unit="kg"
                      onChange={(mass) => setLiquidCfg((c) => ({ ...c, mass }))}
                    />
                    <SliderField
                      label="Object Volume (V)"
                      value={liquidCfg.volume * 1000}
                      min={2}
                      max={20}
                      step={1}
                      unit="L"
                      onChange={(liters) =>
                        setLiquidCfg((c) => ({ ...c, volume: liters / 1000 }))
                      }
                    />
                    <SliderField
                      label="Fluid Density (ρ)"
                      value={liquidCfg.fluidDensity}
                      min={500}
                      max={2000}
                      step={25}
                      unit="kg/m³"
                      onChange={(fluidDensity) =>
                        setLiquidCfg((c) => ({
                          ...c,
                          fluidDensity,
                          fluidName: "Custom",
                        }))
                      }
                    />
                  </>
                )}

                {/* Quick Summary Card */}
                <div className="mt-2 p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)] text-xs space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    Status
                  </div>
                  <div className="font-mono text-[var(--accent)] font-semibold">
                    {snapshot.statusLabel}
                  </div>
                  <div className="flex justify-between pt-1 text-[11px]">
                    <span className="text-[var(--fg-muted)]">Total Energy</span>
                    <span className="font-mono">{snapshot.totalEnergy.toFixed(2)} J</span>
                  </div>
                </div>
              </div>
            </aside>
          </div>

          {/* BOTTOM PANEL: Expressions Area (Equations / Derivation / Live Values) */}
          <section className="h-44 sm:h-40 shrink-0 bg-[var(--panel)] border-t border-[var(--border)] flex flex-col overflow-hidden">
            <div className="px-3 py-1.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] mr-2">
                  Expressions
                </span>
                {(
                  [
                    { id: "equations", label: "Equations" },
                    { id: "derivation", label: "Derivation" },
                    { id: "values", label: "Live Values" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setExprTab(tab.id)}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                      exprTab === tab.id
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="hidden sm:inline text-[11px] font-mono text-[var(--fg-muted)]">
                t = {simTime.toFixed(2)} s · SI Units
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-3.5 py-2.5">
              {exprTab === "equations" && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 font-mono text-xs">
                  {mode === "solid" && (
                    <>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Normal Force
                        </div>
                        <div className="text-[var(--fg)]">N = m·g·cos(θ)</div>
                        <div className="text-[var(--accent)] font-semibold mt-1">
                          = {snapshot.secondaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Friction Force
                        </div>
                        <div className="text-[var(--fg)]">f = μ·N</div>
                        <div className="text-orange-400 font-semibold mt-1">
                          = {snapshot.tertiaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Net Acceleration
                        </div>
                        <div className="text-[var(--fg)]">a = g(sin θ − μₖ cos θ)</div>
                        <div className="text-emerald-400 font-semibold mt-1">
                          = {snapshot.acc.toFixed(3)} m/s²
                        </div>
                      </div>
                    </>
                  )}
                  {mode === "spring" && (
                    <>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Restoring Force
                        </div>
                        <div className="text-[var(--fg)]">Fₛ = −k·x</div>
                        <div className="text-purple-400 font-semibold mt-1">
                          = {snapshot.primaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Damping Force
                        </div>
                        <div className="text-[var(--fg)]">F_d = −c·v</div>
                        <div className="text-orange-400 font-semibold mt-1">
                          = {snapshot.secondaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Natural Frequency
                        </div>
                        <div className="text-[var(--fg)]">ω₀ = √(k / m)</div>
                        <div className="text-[var(--accent)] font-semibold mt-1">
                          = {Math.sqrt(springCfg.stiffness / springCfg.mass).toFixed(3)} rad/s
                        </div>
                      </div>
                    </>
                  )}
                  {mode === "liquid" && (
                    <>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Buoyant Force
                        </div>
                        <div className="text-[var(--fg)]">F_b = ρ·V·g</div>
                        <div className="text-emerald-400 font-semibold mt-1">
                          = {snapshot.secondaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Weight
                        </div>
                        <div className="text-[var(--fg)]">W = m·g</div>
                        <div className="text-red-400 font-semibold mt-1">
                          = {snapshot.primaryForce.toFixed(2)} N
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]">
                        <div className="text-[10px] font-sans text-[var(--fg-muted)] uppercase mb-1">
                          Object Density
                        </div>
                        <div className="text-[var(--fg)]">ρ_obj = m / V</div>
                        <div className="text-[var(--accent)] font-semibold mt-1">
                          = {(liquidCfg.mass / liquidCfg.volume).toFixed(0)} kg/m³
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {exprTab === "derivation" && (
                <ol className="space-y-1.5 text-xs font-mono text-[var(--fg-muted)] list-decimal list-inside">
                  {mode === "solid" && (
                    <>
                      <li>
                        Resolve weight: <span className="text-[var(--fg)]">W∥ = mg sin θ, W⊥ = mg cos θ</span>
                      </li>
                      <li>
                        Perpendicular balance: <span className="text-[var(--fg)]">N = mg cos({solidCfg.angleDeg}°) = {snapshot.secondaryForce.toFixed(2)} N</span>
                      </li>
                      <li>
                        Check static hold: <span className="text-[var(--fg)]">μₛN = {(solidCfg.muStatic * snapshot.secondaryForce).toFixed(2)} N</span>
                      </li>
                      <li>
                        Apply Newton&apos;s 2nd law: <span className="text-[var(--accent)]">a = g(sin θ − μₖ cos θ) = {snapshot.acc.toFixed(3)} m/s²</span>
                      </li>
                    </>
                  )}
                  {mode === "spring" && (
                    <>
                      <li>
                        Equation of motion: <span className="text-[var(--fg)]">m·ẍ + c·ẋ + k·x = 0</span>
                      </li>
                      <li>
                        Damping ratio: <span className="text-[var(--fg)]">ζ = c / (2√(km)) = {(springCfg.damping / (2 * Math.sqrt(springCfg.stiffness * springCfg.mass))).toFixed(3)}</span>
                      </li>
                      <li>
                        Regime: <span className="text-[var(--accent)]">{snapshot.statusLabel}</span>
                      </li>
                    </>
                  )}
                  {mode === "liquid" && (
                    <>
                      <li>
                        Compute object density: <span className="text-[var(--fg)]">ρ_obj = {liquidCfg.mass.toFixed(1)} / {liquidCfg.volume.toFixed(4)} = {(liquidCfg.mass / liquidCfg.volume).toFixed(0)} kg/m³</span>
                      </li>
                      <li>
                        Archimedes principle: <span className="text-[var(--fg)]">F_b = ρ_fluid · V · g = {snapshot.secondaryForce.toFixed(2)} N</span>
                      </li>
                      <li>
                        Net vertical force: <span className="text-[var(--accent)]">F_net = F_b − mg = {(snapshot.secondaryForce - snapshot.primaryForce).toFixed(2)} N</span>
                      </li>
                    </>
                  )}
                </ol>
              )}

              {exprTab === "values" && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 font-mono text-xs">
                  {[
                    { k: "Position", v: `${snapshot.pos.toFixed(3)} m` },
                    { k: "Velocity", v: `${snapshot.vel.toFixed(3)} m/s` },
                    { k: "Accel", v: `${snapshot.acc.toFixed(3)} m/s²` },
                    { k: "Kinetic E", v: `${snapshot.kineticEnergy.toFixed(2)} J` },
                    { k: "Potential E", v: `${snapshot.potentialEnergy.toFixed(2)} J` },
                    { k: "Total E", v: `${snapshot.totalEnergy.toFixed(2)} J` },
                  ].map((m) => (
                    <div
                      key={m.k}
                      className="p-2 rounded-lg bg-[var(--panel-alt)] border border-[var(--border)]"
                    >
                      <div className="text-[10px] font-sans text-[var(--fg-muted)]">{m.k}</div>
                      <div className="font-semibold text-[var(--fg)] mt-0.5">{m.v}</div>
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
