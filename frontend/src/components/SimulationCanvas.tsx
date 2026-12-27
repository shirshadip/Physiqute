"use client";

import React from "react";
import type {
  LiquidConfig,
  PhysicsStateMode,
  SimSnapshot,
  SolidConfig,
  SpringConfig,
} from "@/lib/physics";

interface SimulationCanvasProps {
  mode: PhysicsStateMode;
  solidCfg: SolidConfig;
  springCfg: SpringConfig;
  liquidCfg: LiquidConfig;
  snapshot: SimSnapshot;
  showGrid: boolean;
  showVectors: boolean;
  showLabels: boolean;
  zoom: number;
}

function VectorArrow({
  x1,
  y1,
  dx,
  dy,
  color,
  label,
  showLabel,
}: {
  x1: number;
  y1: number;
  dx: number;
  dy: number;
  color: string;
  label: string;
  showLabel: boolean;
}) {
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;
  const x2 = x1 + dx;
  const y2 = y1 + dy;
  const ux = dx / len;
  const uy = dy / len;
  const head = 9;
  const px = -uy * 4.5;
  const py = ux * 4.5;
  const ax = x2 - ux * head;
  const ay = y2 - uy * head;

  return (
    <g>
      <line x1={x1} y1={y1} x2={ax} y2={ay} stroke={color} strokeWidth="2.8" strokeLinecap="round" />
      <polygon
        points={`${x2},${y2} ${ax + px},${ay + py} ${ax - px},${ay - py}`}
        fill={color}
      />
      {showLabel && (
        <text
          x={x2 + ux * 10}
          y={y2 + uy * 10 + 4}
          fill={color}
          fontSize="11"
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

export function SimulationCanvas({
  mode,
  solidCfg,
  springCfg,
  liquidCfg,
  snapshot,
  showGrid,
  showVectors,
  showLabels,
  zoom,
}: SimulationCanvasProps) {
  const vbW = 760 / zoom;
  const vbH = 420 / zoom;
  const vbX = (760 - vbW) / 2;
  const vbY = (420 - vbH) / 2;

  const renderSolidScene = () => {
    const rad = (solidCfg.angleDeg * Math.PI) / 180;
    const baseLen = 400;
    const xStart = 180;
    const yBottom = 345;
    const rampH = Math.min(255, Math.tan(rad) * baseLen);
    const actualBase = rampH / Math.max(0.01, Math.tan(rad));
    const xTop = xStart;
    const yTop = yBottom - rampH;
    const xRight = xStart + actualBase;

    const slopeLen = Math.hypot(actualBase, rampH);
    const pxPerMeter = slopeLen / Math.max(1, solidCfg.rampLength);
    const maxSlide = Math.max(0.5, solidCfg.rampLength - 0.6);
    const frac = Math.min(1, snapshot.pos / maxSlide);
    const along = 36 + frac * (slopeLen - 96);

    const ux = (xRight - xTop) / slopeLen;
    const uy = (yBottom - yTop) / slopeLen;
    const nx = uy; // Outward perpendicular pointing up-right
    const ny = -ux;

    const boxW = 54;
    const boxH = solidCfg.shapeKind === "sphere" ? 46 : 38;
    const cx = xTop + ux * along + nx * (boxH / 2);
    const cy = yTop + uy * along + ny * (boxH / 2);

    const weightScale = 3.2;
    const wLen = Math.min(95, Math.max(26, snapshot.primaryForce * weightScale));
    const nLen = Math.min(90, Math.max(20, snapshot.secondaryForce * weightScale));
    const fLen = Math.min(80, Math.max(0, snapshot.tertiaryForce * weightScale));

    return (
      <g>
        {/* Floor */}
        <line x1="60" y1={yBottom} x2="700" y2={yBottom} stroke="var(--axis)" strokeWidth="2.5" />

        {/* Inclined Plane */}
        <polygon
          points={`${xTop},${yBottom} ${xRight},${yBottom} ${xTop},${yTop}`}
          fill="var(--panel-alt)"
          stroke="#64748b"
          strokeWidth="2.2"
        />

        {/* Angle Arc */}
        <path
          d={`M ${xRight - 46} ${yBottom} A 46 46 0 0 1 ${xRight - Math.cos(rad) * 46} ${yBottom - Math.sin(rad) * 46}`}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.8"
        />
        {showLabels && (
          <text
            x={xRight - 64}
            y={yBottom - 10}
            fill="#38bdf8"
            fontSize="12"
            fontWeight="600"
            fontFamily="var(--font-mono), monospace"
          >
            θ={solidCfg.angleDeg.toFixed(0)}°
          </text>
        )}

        {/* Motion Trail */}
        {frac > 0.01 && (
          <line
            x1={xTop + ux * 36 + nx * (boxH / 2)}
            y1={yTop + uy * 36 + ny * (boxH / 2)}
            x2={cx}
            y2={cy}
            stroke="#38bdf8"
            strokeWidth="2"
            strokeDasharray="5 5"
            opacity="0.65"
          />
        )}

        {/* Block or Sphere */}
        <g transform={`translate(${cx}, ${cy}) rotate(${solidCfg.angleDeg})`}>
          {solidCfg.shapeKind === "sphere" ? (
            <circle
              cx="0"
              cy="0"
              r={boxH / 2}
              fill="url(#objGrad)"
              stroke="#fbbf24"
              strokeWidth="2"
            />
          ) : (
            <rect
              x={-boxW / 2}
              y={-boxH / 2}
              width={boxW}
              height={boxH}
              rx="6"
              fill="url(#objGrad)"
              stroke="#fbbf24"
              strokeWidth="2"
            />
          )}
          <text
            x="0"
            y="4"
            textAnchor="middle"
            fill="#0f172a"
            fontSize="11"
            fontWeight="700"
            fontFamily="var(--font-mono), monospace"
          >
            {solidCfg.mass.toFixed(1)}kg
          </text>
        </g>

        {/* Force Vectors */}
        {showVectors && (
          <>
            <VectorArrow
              x1={cx}
              y1={cy}
              dx={0}
              dy={wLen}
              color="#ef4444"
              label={`mg=${snapshot.primaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
            <VectorArrow
              x1={cx}
              y1={cy}
              dx={nx * nLen}
              dy={ny * nLen}
              color="#22c55e"
              label={`N=${snapshot.secondaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
            <VectorArrow
              x1={cx}
              y1={cy}
              dx={-ux * fLen}
              dy={-uy * fLen}
              color="#f97316"
              label={`f=${snapshot.tertiaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
            {snapshot.acc > 0.05 && (
              <VectorArrow
                x1={cx + nx * (boxH / 2 + 12)}
                y1={cy + ny * (boxH / 2 + 12)}
                dx={ux * Math.min(72, snapshot.acc * 12)}
                dy={uy * Math.min(72, snapshot.acc * 12)}
                color="#38bdf8"
                label={`a=${snapshot.acc.toFixed(2)}m/s²`}
                showLabel={showLabels}
              />
            )}
          </>
        )}

        {/* Scale Marker */}
        {showLabels && (
          <text x="68" y="368" fill="var(--fg-muted)" fontSize="11" fontFamily="var(--font-mono), monospace">
            Scale: {pxPerMeter.toFixed(0)} px/m · x = {snapshot.pos.toFixed(2)} m
          </text>
        )}
      </g>
    );
  };

  const renderSpringScene = () => {
    const wallX = 110;
    const eqX = 390;
    const floorY = 275;
    const massX = eqX + snapshot.pos * 135;
    const clampedMassX = Math.max(wallX + 60, Math.min(640, massX));

    // Zig-zag spring coil path
    const coils = 12;
    const startX = wallX + 12;
    const endX = clampedMassX - 34;
    const seg = (endX - startX) / coils;
    let d = `M ${wallX} ${floorY - 34} L ${startX} ${floorY - 34}`;
    for (let i = 0; i < coils; i++) {
      const px = startX + seg * (i + 0.5);
      const py = i % 2 === 0 ? floorY - 52 : floorY - 16;
      d += ` L ${px} ${py}`;
    }
    d += ` L ${endX} ${floorY - 34} L ${clampedMassX - 30} ${floorY - 34}`;

    return (
      <g>
        {/* Floor & Wall */}
        <line x1={wallX} y1="120" x2={wallX} y2={floorY} stroke="var(--axis)" strokeWidth="4" />
        <line x1={wallX} y1={floorY} x2="680" y2={floorY} stroke="var(--axis)" strokeWidth="2.5" />

        {/* Equilibrium Marker */}
        <line x1={eqX} y1="160" x2={eqX} y2={floorY + 18} stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="5 5" opacity="0.6" />
        {showLabels && (
          <text x={eqX} y={floorY + 34} textAnchor="middle" fill="#38bdf8" fontSize="11" fontFamily="var(--font-mono), monospace">
            x = 0 (equilibrium)
          </text>
        )}

        {/* Spring */}
        <path d={d} fill="none" stroke="#a855f7" strokeWidth="2.8" strokeLinejoin="round" />

        {/* Mass Block */}
        <rect
          x={clampedMassX - 30}
          y={floorY - 64}
          width="60"
          height="60"
          rx="8"
          fill="url(#objGrad)"
          stroke="#fbbf24"
          strokeWidth="2"
        />
        <text
          x={clampedMassX}
          y={floorY - 30}
          textAnchor="middle"
          fill="#0f172a"
          fontSize="12"
          fontWeight="700"
          fontFamily="var(--font-mono), monospace"
        >
          {springCfg.mass.toFixed(1)}kg
        </text>

        {/* Force Vectors */}
        {showVectors && (
          <>
            <VectorArrow
              x1={clampedMassX}
              y1={floorY - 34}
              dx={Math.max(-95, Math.min(95, snapshot.primaryForce * 3))}
              dy={0}
              color="#a855f7"
              label={`Fs=${snapshot.primaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
            {Math.abs(snapshot.vel) > 0.05 && (
              <VectorArrow
                x1={clampedMassX}
                y1={floorY - 80}
                dx={Math.max(-80, Math.min(80, snapshot.vel * 25))}
                dy={0}
                color="#38bdf8"
                label={`v=${snapshot.vel.toFixed(2)}m/s`}
                showLabel={showLabels}
              />
            )}
          </>
        )}
      </g>
    );
  };

  const renderLiquidScene = () => {
    const tankX = 210;
    const tankW = 340;
    const tankTop = 105;
    const tankBottom = 355;
    const waterY = 175;

    const objY = waterY - snapshot.pos * 100;
    const clampedY = Math.max(tankTop + 26, Math.min(tankBottom - 36, objY));

    const fluidFill =
      liquidCfg.fluidName === "Oil"
        ? "rgba(234, 179, 8, 0.28)"
        : liquidCfg.fluidName === "Honey"
          ? "rgba(245, 158, 11, 0.38)"
          : "rgba(56, 189, 248, 0.28)";
    const fluidStroke =
      liquidCfg.fluidName === "Oil"
        ? "#eab308"
        : liquidCfg.fluidName === "Honey"
          ? "#f59e0b"
          : "#38bdf8";

    return (
      <g>
        {/* Fluid Body */}
        <rect
          x={tankX + 2}
          y={waterY}
          width={tankW - 4}
          height={tankBottom - waterY - 2}
          fill={fluidFill}
        />
        <line x1={tankX + 2} y1={waterY} x2={tankX + tankW - 2} y2={waterY} stroke={fluidStroke} strokeWidth="2.5" />

        {/* Tank Walls */}
        <path
          d={`M ${tankX} ${tankTop} L ${tankX} ${tankBottom} L ${tankX + tankW} ${tankBottom} L ${tankX + tankW} ${tankTop}`}
          fill="none"
          stroke="var(--axis)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Submerged / Floating Object */}
        <rect
          x={348}
          y={clampedY - 30}
          width="64"
          height="60"
          rx="8"
          fill="url(#objGrad)"
          stroke="#fbbf24"
          strokeWidth="2"
        />
        <text
          x="380"
          y={clampedY + 4}
          textAnchor="middle"
          fill="#0f172a"
          fontSize="12"
          fontWeight="700"
          fontFamily="var(--font-mono), monospace"
        >
          {liquidCfg.mass.toFixed(1)}kg
        </text>

        {/* Force Vectors */}
        {showVectors && (
          <>
            <VectorArrow
              x1={380}
              y1={clampedY}
              dx={0}
              dy={Math.min(82, Math.max(20, snapshot.primaryForce * 1.4))}
              color="#ef4444"
              label={`mg=${snapshot.primaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
            <VectorArrow
              x1={380}
              y1={clampedY}
              dx={0}
              dy={-Math.min(92, Math.max(20, snapshot.secondaryForce * 1.4))}
              color="#22c55e"
              label={`Fb=${snapshot.secondaryForce.toFixed(1)}N`}
              showLabel={showLabels}
            />
          </>
        )}

        {showLabels && (
          <text x={tankX + 12} y={tankBottom - 12} fill={fluidStroke} fontSize="12" fontWeight="600" fontFamily="var(--font-mono), monospace">
            {liquidCfg.fluidName} · ρ = {liquidCfg.fluidDensity} kg/m³
          </text>
        )}
      </g>
    );
  };

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="w-full h-full select-none"
      role="img"
      aria-label="Interactive physics simulation canvas"
    >
      <defs>
        <pattern id="minorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--grid-minor)" strokeWidth="0.8" />
        </pattern>
        <pattern id="majorGrid" width="100" height="100" patternUnits="userSpaceOnUse">
          <rect width="100" height="100" fill="url(#minorGrid)" />
          <path d="M 100 0 L 0 0 0 100" fill="none" stroke="var(--grid-major)" strokeWidth="1.2" />
        </pattern>
        <linearGradient id="objGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>

      {/* Canvas Background */}
      <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="var(--canvas-bg)" />
      {showGrid && <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="url(#majorGrid)" />}

      {mode === "solid" && renderSolidScene()}
      {mode === "spring" && renderSpringScene()}
      {mode === "liquid" && renderLiquidScene()}
    </svg>
  );
}
