"use client";

import React, { useRef, useState } from "react";
import { getWedgeGeometry } from "@/lib/engine-2d";
import type {
  EnvironmentRegion,
  ExperimentScene,
  ForceBreakdown,
  PhysicalField,
  PhysicalObject,
  SelectedEntity,
  TrailPoint,
} from "@/lib/scene-types";

export interface OverlayFlags {
  grid: boolean;
  vectors: boolean;
  fields: boolean;
  regions: boolean;
  trails: boolean;
  labels: boolean;
}

interface Viewport2DProps {
  scene: ExperimentScene;
  forcesByObject: Record<string, ForceBreakdown>;
  trailsByObject: Record<string, TrailPoint[]>;
  selected: SelectedEntity | null;
  overlays: OverlayFlags;
  time: number;
  isPlaying: boolean;
  onSelect: (entity: SelectedEntity | null) => void;
  onMoveObject: (id: string, x: number, y: number) => void;
  onMoveEnvironment: (id: string, x: number, y: number) => void;
  onMoveAnchor: (constraintId: string, x: number, y: number) => void;
}

function VectorArrow({
  x1,
  y1,
  vx,
  vy,
  scale,
  color,
  label,
  showLabel,
  dashed = false,
}: {
  x1: number;
  y1: number;
  vx: number;
  vy: number;
  scale: number;
  color: string;
  label: string;
  showLabel: boolean;
  dashed?: boolean;
}) {
  const dx = vx * scale;
  const dy = -vy * scale; // world +Y is up, SVG +Y is down
  const rawLen = Math.hypot(dx, dy);
  if (rawLen < 5) return null;
  const clamped = Math.min(115, rawLen);
  const k = clamped / rawLen;
  const cdx = dx * k;
  const cdy = dy * k;
  const x2 = x1 + cdx;
  const y2 = y1 + cdy;
  const ux = cdx / clamped;
  const uy = cdy / clamped;
  const head = 8;
  const px = -uy * 4.2;
  const py = ux * 4.2;
  const ax = x2 - ux * head;
  const ay = y2 - uy * head;

  return (
    <g pointerEvents="none">
      <line
        x1={x1}
        y1={y1}
        x2={ax}
        y2={ay}
        stroke={color}
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeDasharray={dashed ? "4 3" : undefined}
      />
      <polygon
        points={`${x2},${y2} ${ax + px},${ay + py} ${ax - px},${ay - py}`}
        fill={color}
      />
      {showLabel && (
        <text
          x={x2 + ux * 11}
          y={y2 + uy * 11 + 3.5}
          fill={color}
          fontSize="10.5"
          fontWeight="600"
          fontFamily="var(--font-mono), monospace"
          textAnchor="middle"
        >
          {label}
        </text>
      )}
    </g>
  );
}

export function Viewport2D({
  scene,
  forcesByObject,
  trailsByObject,
  selected,
  overlays,
  time,
  isPlaying,
  onSelect,
  onMoveObject,
  onMoveEnvironment,
  onMoveAnchor,
}: Viewport2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cam, setCam] = useState({ cx: 0, cy: 3.3, ppm: 62 });
  const dragRef = useRef<
    | null
    | {
        mode: "pan" | "object" | "environment" | "anchor";
        id?: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
  >(null);

  const viewW = 1000;
  const viewH = 560;

  const toScreen = (wx: number, wy: number) => ({
    sx: viewW / 2 + (wx - cam.cx) * cam.ppm,
    sy: viewH / 2 - (wy - cam.cy) * cam.ppm,
  });

  const clientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { wx: 0, wy: 0 };
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * viewW;
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * viewH;
    return {
      wx: cam.cx + (sx - viewW / 2) / cam.ppm,
      wy: cam.cy - (sy - viewH / 2) / cam.ppm,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.mode === "pan") {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dxPx = ((e.clientX - drag.startX) / Math.max(1, rect.width)) * viewW;
      const dyPx = ((e.clientY - drag.startY) / Math.max(1, rect.height)) * viewH;
      setCam((c) => ({
        ...c,
        cx: drag.origX - dxPx / c.ppm,
        cy: drag.origY + dyPx / c.ppm,
      }));
      return;
    }
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    const nx = +(drag.origX + (wx - drag.startX)).toFixed(2);
    const ny = +Math.max(0.2, drag.origY + (wy - drag.startY)).toFixed(2);
    if (drag.mode === "object" && drag.id) onMoveObject(drag.id, nx, ny);
    else if (drag.mode === "environment" && drag.id) onMoveEnvironment(drag.id, nx, ny);
    else if (drag.mode === "anchor" && drag.id) onMoveAnchor(drag.id, nx, ny);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setCam((c) => ({
      ...c,
      ppm: Math.max(28, Math.min(130, c.ppm * factor)),
    }));
  };

  const renderEnvironment = (env: EnvironmentRegion) => {
    if (!env.visible || !overlays.regions) return null;
    const isSel = selected?.kind === "environment" && selected.id === env.id;
    const tl = toScreen(env.center.x - env.size.x / 2, env.center.y + env.size.y / 2);
    const w = env.size.x * cam.ppm;
    const h = env.size.y * cam.ppm;
    const strokeDash = env.kind === "vacuum" ? "7 5" : env.kind === "air" ? "5 5" : undefined;

    // Animated visual airflow streamlines for Wind regions (explicitly NOT CFD!)
    const windSpeed = Math.hypot(env.properties.windVelocity.x, env.properties.windVelocity.y);
    const streamlines: React.ReactNode[] = [];
    if (env.kind === "wind" && overlays.fields && windSpeed > 0.2) {
      const ux = env.properties.windVelocity.x / windSpeed;
      const uy = env.properties.windVelocity.y / windSpeed;
      const rows = 4;
      const cols = 4;
      const phase = (time * Math.min(6, Math.max(1.2, windSpeed * 0.45))) % 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const fx = ((c + phase * Math.sign(env.properties.windVelocity.x || 1) + cols) % cols) / cols;
          const fy = (r + 0.5) / rows;
          const x1 = tl.sx + fx * w;
          const y1 = tl.sy + fy * h;
          const seg = 28;
          const x2 = x1 + ux * seg;
          const y2 = y1 - uy * seg;
          streamlines.push(
            <g key={`${r}-${c}`} opacity="0.58" pointerEvents="none">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={env.properties.color} strokeWidth="1.6" strokeLinecap="round" />
              <circle cx={x2} cy={y2} r="2" fill={env.properties.color} />
            </g>
          );
        }
      }
    }

    // Subtle rising heat waves for Thermal regions
    const heatLines: React.ReactNode[] = [];
    if (env.kind === "thermal" && overlays.fields) {
      const offset = (time * 28) % 24;
      for (let i = 0; i < 4; i++) {
        const hx = tl.sx + ((i + 0.5) / 4) * w;
        const hy = tl.sy + h - 18 - offset;
        heatLines.push(
          <path
            key={i}
            d={`M ${hx} ${hy} Q ${hx - 6} ${hy - 12} ${hx} ${hy - 24} T ${hx} ${hy - 48}`}
            fill="none"
            stroke="#f97316"
            strokeWidth="1.5"
            opacity="0.45"
            pointerEvents="none"
          />
        );
      }
    }

    return (
      <g
        key={env.id}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect({ kind: "environment", id: env.id });
          if (!env.locked) {
            const { wx, wy } = clientToWorld(e.clientX, e.clientY);
            dragRef.current = {
              mode: "environment",
              id: env.id,
              startX: wx,
              startY: wy,
              origX: env.center.x,
              origY: env.center.y,
            };
          }
        }}
        className="cursor-move"
      >
        <rect
          x={tl.sx}
          y={tl.sy}
          width={w}
          height={h}
          rx={env.kind === "water" ? 4 : 8}
          fill={env.properties.color}
          fillOpacity={env.properties.opacity}
          stroke={isSel ? "#ffffff" : env.properties.color}
          strokeWidth={isSel ? 2.2 : 1.2}
          strokeOpacity={isSel ? 0.95 : 0.6}
          strokeDasharray={strokeDash}
        />
        {env.kind === "water" && (
          <line
            x1={tl.sx}
            y1={tl.sy}
            x2={tl.sx + w}
            y2={tl.sy}
            stroke="#38bdf8"
            strokeWidth="2.5"
            pointerEvents="none"
          />
        )}
        {streamlines}
        {heatLines}
        {overlays.labels && (
          <text
            x={tl.sx + 8}
            y={tl.sy + 16}
            fill={env.properties.color}
            fontSize="10.5"
            fontWeight="600"
            fontFamily="var(--font-mono), monospace"
            pointerEvents="none"
          >
            {env.name}
            {env.kind === "air" || env.kind === "water"
              ? ` (ρ=${env.properties.density})`
              : env.kind === "wind"
                ? ` (v=${env.properties.windVelocity.x.toFixed(1)}, ${env.properties.windVelocity.y.toFixed(1)} m/s)`
                : env.kind === "thermal"
                  ? ` (${env.properties.temperature.toFixed(0)} K)`
                  : env.kind === "vacuum"
                    ? " (Zero drag)"
                    : ""}
          </text>
        )}
      </g>
    );
  };

  const renderField = (field: PhysicalField) => {
    if (!field.visible || !field.enabled || !overlays.fields) return null;
    const isSel = selected?.kind === "field" && selected.id === field.id;
    const tl = toScreen(field.center.x - field.size.x / 2, field.center.y + field.size.y / 2);
    const w = field.size.x * cam.ppm;
    const h = field.size.y * cam.ppm;

    const markers: React.ReactNode[] = [];
    const cols = field.isGlobal ? 6 : 4;
    const rows = field.isGlobal ? 3 : 3;

    if (field.kind === "magnetic") {
      const bz = field.vector.z;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = tl.sx + ((c + 0.5) / cols) * w;
          const y = tl.sy + ((r + 0.5) / rows) * h;
          markers.push(
            <g key={`${r}-${c}`} opacity="0.55" pointerEvents="none">
              <circle cx={x} cy={y} r="7" fill="none" stroke={field.color} strokeWidth="1.2" />
              {bz >= 0 ? (
                <circle cx={x} cy={y} r="2.2" fill={field.color} />
              ) : (
                <path d={`M ${x - 3.5} ${y - 3.5} L ${x + 3.5} ${y + 3.5} M ${x + 3.5} ${y - 3.5} L ${x - 3.5} ${y + 3.5}`} stroke={field.color} strokeWidth="1.3" />
              )}
            </g>
          );
        }
      }
    } else {
      const mag = Math.hypot(field.vector.x, field.vector.y);
      if (mag > 0.05) {
        const ux = field.vector.x / mag;
        const uy = -field.vector.y / mag;
        const len = 24;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = tl.sx + ((c + 0.5) / cols) * w;
            const y = tl.sy + ((r + 0.5) / rows) * h;
            const x2 = x + ux * len;
            const y2 = y + uy * len;
            const px = -uy * 3;
            const py = ux * 3;
            markers.push(
              <g key={`${r}-${c}`} opacity="0.34" pointerEvents="none">
                <line x1={x} y1={y} x2={x2} y2={y2} stroke={field.color} strokeWidth="1.4" />
                <polygon
                  points={`${x2},${y2} ${x2 - ux * 6 + px},${y2 - uy * 6 + py} ${x2 - ux * 6 - px},${y2 - uy * 6 - py}`}
                  fill={field.color}
                />
              </g>
            );
          }
        }
      }
    }

    return (
      <g
        key={field.id}
        onClick={(e) => {
          e.stopPropagation();
          onSelect({ kind: "field", id: field.id });
        }}
      >
        {!field.isGlobal && (
          <rect
            x={tl.sx}
            y={tl.sy}
            width={w}
            height={h}
            rx={6}
            fill="none"
            stroke={field.color}
            strokeWidth={isSel ? 2.2 : 1}
            strokeDasharray="3 4"
            opacity="0.7"
          />
        )}
        {markers}
      </g>
    );
  };

  const renderObject = (obj: PhysicalObject) => {
    if (!obj.visible) return null;
    const isSel = selected?.kind === "object" && selected.id === obj.id;
    const pos = isPlaying ? obj.physics.position : obj.physics.position;
    const screen = toScreen(pos.x, pos.y);
    const rot = obj.physics.rotationDeg.z;

    const commonProps = {
      onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
        e.stopPropagation();
        onSelect({ kind: "object", id: obj.id });
        if (!obj.locked) {
          const { wx, wy } = clientToWorld(e.clientX, e.clientY);
          dragRef.current = {
            mode: "object",
            id: obj.id,
            startX: wx,
            startY: wy,
            origX: obj.physics.position.x,
            origY: obj.physics.position.y,
          };
        }
      },
      className: obj.locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
    };

    // Wedge / Inclined Plane
    if (obj.geometry === "wedge") {
      const wg = getWedgeGeometry(obj);
      const pL = toScreen(wg.xL, wg.yBot);
      const pR = toScreen(wg.xR, wg.yBot);
      const pT = toScreen(wg.xL, wg.yTop);
      return (
        <g key={obj.id} {...commonProps}>
          <polygon
            points={`${pL.sx},${pL.sy} ${pR.sx},${pR.sy} ${pT.sx},${pT.sy}`}
            fill={obj.material.color}
            fillOpacity="0.88"
            stroke={isSel ? "#38bdf8" : "#94a3b8"}
            strokeWidth={isSel ? 2.8 : 1.8}
          />
          {overlays.labels && (
            <text
              x={pR.sx - 44}
              y={pR.sy - 10}
              fill="#38bdf8"
              fontSize="11"
              fontWeight="600"
              fontFamily="var(--font-mono), monospace"
            >
              θ={wg.angleDeg.toFixed(0)}°
            </text>
          )}
        </g>
      );
    }

    const rPx = (obj.dimensions.radius ?? obj.dimensions.width / 2) * cam.ppm;
    const wPx = obj.dimensions.width * cam.ppm;
    const hPx = obj.dimensions.height * cam.ppm;

    const fb = forcesByObject[obj.id];

    return (
      <g key={obj.id}>
        <g {...commonProps} transform={`translate(${screen.sx}, ${screen.sy}) rotate(${-rot})`}>
          {obj.geometry === "sphere" && (
            <>
              <circle r={rPx} fill={obj.material.color} stroke={isSel ? "#ffffff" : "rgba(255,255,255,0.45)"} strokeWidth={isSel ? 2.6 : 1.5} />
              <circle cx={-rPx * 0.28} cy={-rPx * 0.28} r={rPx * 0.22} fill="rgba(255,255,255,0.35)" />
            </>
          )}
          {obj.geometry === "charge" && (
            <>
              <circle r={rPx} fill={obj.material.color} stroke={isSel ? "#ffffff" : "#fef08a"} strokeWidth={isSel ? 2.8 : 1.8} />
              <text textAnchor="middle" y="4.5" fill="#0f172a" fontSize="14" fontWeight="800">
                {obj.physics.charge >= 0 ? "+" : "−"}
              </text>
            </>
          )}
          {obj.geometry === "cube" && (
            <rect x={-wPx / 2} y={-hPx / 2} width={wPx} height={hPx} rx="5" fill={obj.material.color} stroke={isSel ? "#ffffff" : "rgba(255,255,255,0.45)"} strokeWidth={isSel ? 2.6 : 1.5} />
          )}
          {obj.geometry === "plane" && (
            <rect x={-wPx / 2} y={-hPx / 2} width={wPx} height={hPx} rx="2" fill={obj.material.color} stroke={isSel ? "#ffffff" : "#94a3b8"} strokeWidth={isSel ? 2.6 : 1.5} />
          )}
          {obj.geometry === "cylinder" && (
            <rect x={-wPx / 2} y={-hPx / 2} width={wPx} height={hPx} rx={wPx * 0.22} fill={obj.material.color} stroke={isSel ? "#ffffff" : "rgba(255,255,255,0.45)"} strokeWidth={isSel ? 2.6 : 1.5} />
          )}
          {obj.geometry === "cone" && (
            <polygon points={`0,${-hPx / 2} ${-wPx / 2},${hPx / 2} ${wPx / 2},${hPx / 2}`} fill={obj.material.color} stroke={isSel ? "#ffffff" : "rgba(255,255,255,0.45)"} strokeWidth={isSel ? 2.6 : 1.5} />
          )}
          {obj.geometry === "torus" && (
            <circle r={rPx * 0.85} fill="none" stroke={isSel ? "#ffffff" : obj.material.color} strokeWidth={Math.max(6, rPx * 0.32)} />
          )}
          {!["sphere", "charge", "cube", "plane", "cylinder", "cone", "torus", "wedge"].includes(obj.geometry) && (
            <rect x={-wPx / 2} y={-hPx / 2} width={wPx} height={hPx} rx="6" fill={obj.material.color} fillOpacity="0.45" stroke={isSel ? "#ffffff" : obj.material.color} strokeWidth="2" strokeDasharray="4 3" />
          )}

          {/* Blender-style mini X/Y gizmo on selected object */}
          {isSel && (
            <g pointerEvents="none">
              <line x1="0" y1="0" x2="38" y2="0" stroke="#ef4444" strokeWidth="2.2" />
              <polygon points="44,0 36,-4 36,4" fill="#ef4444" />
              <line x1="0" y1="0" x2="0" y2="-38" stroke="#22c55e" strokeWidth="2.2" />
              <polygon points="0,-44 -4,-36 4,-36" fill="#22c55e" />
            </g>
          )}
        </g>

        {/* Labels */}
        {overlays.labels && (
          <text
            x={screen.sx}
            y={screen.sy - Math.max(rPx, hPx / 2) - 8}
            textAnchor="middle"
            fill={isSel ? "#ffffff" : "var(--fg)"}
            fontSize="10.5"
            fontWeight="600"
            fontFamily="var(--font-mono), monospace"
            pointerEvents="none"
          >
            {obj.name} ({obj.physics.mass.toFixed(1)}kg)
          </text>
        )}

        {/* Force Vectors */}
        {overlays.vectors && fb && !obj.physics.isStatic && (
          <>
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.gravity.x} vy={fb.gravity.y} scale={3.2} color="#ef4444" label="mg" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.drag.x} vy={fb.drag.y} scale={4.2} color="#22d3ee" label="Fd" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.buoyancy.x} vy={fb.buoyancy.y} scale={3.2} color="#22c55e" label="Fb" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.electric.x} vy={fb.electric.y} scale={14} color="#eab308" label="Fe" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.magnetic.x} vy={fb.magnetic.y} scale={14} color="#c084fc" label="Fm" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.spring.x} vy={fb.spring.y} scale={3.2} color="#a855f7" label="Fs" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.normal.x} vy={fb.normal.y} scale={3.2} color="#10b981" label="N" showLabel={overlays.labels} />
            <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.friction.x} vy={fb.friction.y} scale={3.2} color="#f97316" label="f" showLabel={overlays.labels} />
            {isSel && (
              <VectorArrow x1={screen.sx} y1={screen.sy} vx={fb.net.x} vy={fb.net.y} scale={3.2} color="#ffffff" label="Fnet" showLabel={overlays.labels} dashed />
            )}
          </>
        )}
      </g>
    );
  };

  // Render Grid lines in world meters
  const gridLines: React.ReactNode[] = [];
  if (overlays.grid) {
    const minWX = Math.floor(cam.cx - viewW / (2 * cam.ppm)) - 1;
    const maxWX = Math.ceil(cam.cx + viewW / (2 * cam.ppm)) + 1;
    const minWY = Math.floor(cam.cy - viewH / (2 * cam.ppm)) - 1;
    const maxWY = Math.ceil(cam.cy + viewH / (2 * cam.ppm)) + 1;
    for (let x = minWX; x <= maxWX; x++) {
      const p = toScreen(x, 0);
      gridLines.push(
        <line key={`vx-${x}`} x1={p.sx} y1={0} x2={p.sx} y2={viewH} stroke={x === 0 ? "#22c55e" : "var(--grid-major)"} strokeWidth={x === 0 ? 1.4 : 0.8} strokeOpacity={x === 0 ? 0.5 : 0.75} />
      );
    }
    for (let y = minWY; y <= maxWY; y++) {
      const p = toScreen(0, y);
      gridLines.push(
        <line key={`hy-${y}`} x1={0} y1={p.sy} x2={viewW} y2={p.sy} stroke={y === scene.floorY ? "#ef4444" : "var(--grid-major)"} strokeWidth={y === scene.floorY ? 2.4 : 0.8} strokeOpacity={y === scene.floorY ? 0.7 : 0.75} />
      );
    }
  }

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-[var(--canvas-bg)]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="w-full h-full cursor-crosshair touch-none"
        onPointerDown={(e) => {
          onSelect(null);
          dragRef.current = {
            mode: "pan",
            startX: e.clientX,
            startY: e.clientY,
            origX: cam.cx,
            origY: cam.cy,
          };
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        role="img"
        aria-label="2D XY Slice Physics Viewport"
      >
        {/* Grid & Origin Axes */}
        {gridLines}

        {/* Environments (back to front by priority) */}
        {[...scene.environments].sort((a, b) => a.priority - b.priority).map(renderEnvironment)}

        {/* Physical Fields */}
        {scene.fields.map(renderField)}

        {/* Motion Trails */}
        {overlays.trails &&
          scene.objects.map((obj) => {
            const pts = trailsByObject[obj.id];
            if (!pts || pts.length < 2) return null;
            const d = pts
              .map((p, idx) => {
                const s = toScreen(p.x, p.y);
                return `${idx === 0 ? "M" : "L"} ${s.sx.toFixed(1)} ${s.sy.toFixed(1)}`;
              })
              .join(" ");
            return (
              <path
                key={`trail-${obj.id}`}
                d={d}
                fill="none"
                stroke={obj.material.color}
                strokeWidth="2"
                strokeOpacity="0.65"
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            );
          })}

        {/* Spring Constraints */}
        {scene.constraints.map((cst) => {
          if (!cst.visible) return null;
          const target = scene.objects.find((o) => o.id === cst.targetObjectId);
          if (!target) return null;
          const pA = toScreen(cst.anchor.x, cst.anchor.y);
          const pB = toScreen(target.physics.position.x, target.physics.position.y);
          const dx = pB.sx - pA.sx;
          const dy = pB.sy - pA.sy;
          const len = Math.max(10, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;
          const coils = 12;
          let d = `M ${pA.sx} ${pA.sy}`;
          for (let i = 1; i < coils; i++) {
            const t = i / coils;
            const amp = i % 2 === 0 ? 11 : -11;
            d += ` L ${(pA.sx + dx * t + nx * amp).toFixed(1)} ${(pA.sy + dy * t + ny * amp).toFixed(1)}`;
          }
          d += ` L ${pB.sx} ${pB.sy}`;
          return (
            <g key={cst.id}>
              <path d={d} fill="none" stroke="#a855f7" strokeWidth="2.4" strokeLinejoin="round" />
              <circle
                cx={pA.sx}
                cy={pA.sy}
                r="6"
                fill="#a855f7"
                stroke="#ffffff"
                strokeWidth="1.5"
                className="cursor-move"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const { wx, wy } = clientToWorld(e.clientX, e.clientY);
                  dragRef.current = {
                    mode: "anchor",
                    id: cst.id,
                    startX: wx,
                    startY: wy,
                    origX: cst.anchor.x,
                    origY: cst.anchor.y,
                  };
                }}
              />
            </g>
          );
        })}

        {/* Physical Objects */}
        {scene.objects.map(renderObject)}
      </svg>

      {/* Bottom-left camera zoom pill */}
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-[var(--panel)]/85 border border-[var(--border)] rounded-md p-0.5 backdrop-blur-sm text-[11px] font-mono">
        <button type="button" onClick={() => setCam((c) => ({ ...c, ppm: Math.max(28, c.ppm * 0.85) }))} className="w-6 h-6 hover:bg-[var(--panel-alt)] rounded cursor-pointer">−</button>
        <span className="px-1 text-[var(--fg-muted)]">{Math.round((cam.ppm / 62) * 100)}%</span>
        <button type="button" onClick={() => setCam((c) => ({ ...c, ppm: Math.min(130, c.ppm * 1.15) }))} className="w-6 h-6 hover:bg-[var(--panel-alt)] rounded cursor-pointer">+</button>
        <button type="button" onClick={() => setCam({ cx: 0, cy: 3.3, ppm: 62 })} className="px-1.5 h-6 hover:bg-[var(--panel-alt)] rounded text-[10px] text-[var(--fg-muted)] cursor-pointer">Reset View</button>
      </div>

      {/* Bottom-right scientific honesty badge */}
      <div className="hidden sm:block absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[var(--panel)]/85 border border-[var(--border)] backdrop-blur-sm text-[10px] font-mono text-[var(--fg-muted)]">
        2D XY Slice (z = 0) of 3D World · Visual streamlines (not CFD) · Drag objects/regions
      </div>
    </div>
  );
}
